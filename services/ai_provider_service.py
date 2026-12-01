"""
Local Ollama AI Provider Service for Relate (LuxStore).
Connects strictly to the local Ollama REST API (http://localhost:11434/api/chat)
using lightweight open-weight models (default: qwen2.5:3b) with zero paid APIs.
Includes availability caching, request timeouts, and strict JSON schema validation.
"""

import json
import time
import urllib.request
import urllib.error
from config.config import Config


ALLOWED_INTENTS = {
    "greeting",
    "search_products",
    "recommend_products",
    "filter_products",
    "compare_products",
    "product_details",
    "add_to_cart",
    "remove_from_cart",
    "view_cart",
    "sort_products",
    "follow_up",
    "help",
    "unknown",
}


class OllamaAIService:
    """Client for local Ollama REST API with strict structured-output validation."""

    def __init__(self):
        self.base_url = Config.OLLAMA_BASE_URL
        self.model = Config.OLLAMA_MODEL
        self.api_key = Config.OLLAMA_API_KEY
        self.enabled = Config.AI_ENABLED and Config.AI_PROVIDER == "ollama"
        self.timeout = Config.AI_TIMEOUT_SECONDS
        self._health_cache = {"checked_at": 0.0, "available": False, "model_installed": False, "error": None}
        self._health_ttl = 20.0  # seconds

    def _build_headers(self, extra: dict = None) -> dict:
        headers = dict(extra or {})
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def check_health(self, force: bool = False) -> dict:
        """Check if local Ollama server is running and the configured model is installed."""
        if not self.enabled:
            return {"available": False, "model_installed": False, "model": self.model, "error": "AI disabled by config"}

        now = time.time()
        if not force and (now - self._health_cache["checked_at"]) < self._health_ttl:
            return {
                "available": self._health_cache["available"],
                "model_installed": self._health_cache["model_installed"],
                "model": self.model,
                "error": self._health_cache["error"],
            }

        available = False
        model_installed = False
        error_msg = None

        try:
            health_url = f"{self.base_url}/api/tags".replace("://localhost:", "://127.0.0.1:")
            req = urllib.request.Request(
                health_url,
                headers=self._build_headers(),
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=0.6) as resp:
                if resp.status == 200:
                    payload = json.loads(resp.read().decode("utf-8"))
                    available = True
                    models = [m.get("name", "") for m in payload.get("models", [])]
                    target_base = self.model.split(":")[0].lower()
                    model_installed = any(
                        m.lower() == self.model.lower() or m.lower().startswith(target_base + ":")
                        for m in models
                    )
                    if not model_installed:
                        error_msg = f"Model '{self.model}' not installed. Run: ollama pull {self.model}"
        except Exception as e:
            error_msg = f"Ollama server unreachable at {self.base_url} ({type(e).__name__})"

        self._health_cache = {
            "checked_at": now,
            "available": available,
            "model_installed": model_installed,
            "error": error_msg,
        }
        return {
            "available": available,
            "model_installed": model_installed,
            "model": self.model,
            "error": error_msg,
        }

    def parse_intent(self, query: str, context: dict = None, categories: list = None) -> dict | None:
        """
        Send user query + conversation context to local Ollama /api/chat and return
        a strictly validated structured JSON intent dictionary, or None on fallback.
        """
        health = self.check_health()
        if not health["available"] or not health["model_installed"]:
            return None

        ctx = context or {}
        cat_list = ", ".join(categories or [])
        last_prods = [
            f"#{i+1}: {p.get('Name')} (ID:{p.get('ID')}, Rs.{p.get('Price')})"
            for i, p in enumerate((ctx.get("last_recommended_products") or [])[:5])
        ]

        system_prompt = (
            "You are a strict JSON intent parser for an Indian e-commerce shopping assistant (Relate).\n"
            "Return ONLY a single valid JSON object. Do NOT invent product names, prices, or IDs.\n"
            f"Valid intents: {', '.join(sorted(ALLOWED_INTENTS))}.\n"
            f"Catalog categories: {cat_list}.\n"
            "Schema keys:\n"
            "- intent (string, one of valid intents)\n"
            "- category (string or null)\n"
            "- brand (string or null)\n"
            "- min_price (number or null, INR)\n"
            "- max_price (number or null, INR)\n"
            "- sort_by ('price'|'rating'|null)\n"
            "- sort_order ('ascending'|'descending'|null)\n"
            "- product_id (integer or null)\n"
            "- product_name (string or null)\n"
            "- item_index (1-based integer if user says first/second/third product, else null)\n"
            "- compare_indices (array of two 1-based integers e.g. [1,2] if comparing, else null)\n"
            "- keywords (string of search/use-case terms like 'programming', 'camera', 'wireless headphones', or null)\n"
            "- requires_clarification (boolean)\n"
            "- clarification_question (string or null)"
        )

        context_summary = (
            f"Current context: category={ctx.get('category')}, brand={ctx.get('brand')}, "
            f"max_price={ctx.get('max_price')}, min_price={ctx.get('min_price')}, "
            f"selected_product={ctx.get('selected_product', {}).get('Name') if isinstance(ctx.get('selected_product'), dict) else None}, "
            f"last_recommended=[{'; '.join(last_prods)}]."
        )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"{context_summary}\nUser query: {query}"},
        ]

        body = json.dumps({
            "model": self.model,
            "messages": messages,
            "stream": False,
            "format": "json",
            "options": {
                "temperature": 0.1,
                "num_ctx": 2048,
                "num_predict": 220,
            },
        }).encode("utf-8")

        try:
            req = urllib.request.Request(
                f"{self.base_url}/api/chat",
                data=body,
                headers=self._build_headers({"Content-Type": "application/json"}),
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                if resp.status != 200:
                    return None
                raw = json.loads(resp.read().decode("utf-8"))
                content = raw.get("message", {}).get("content", "").strip()
                parsed = self._extract_and_validate_json(content)
                return parsed
        except Exception:
            return None

    @staticmethod
    def _extract_and_validate_json(content: str) -> dict | None:
        """Extract JSON safely and enforce strict schema & allowed intents."""
        if not content:
            return None
        try:
            start = content.find("{")
            end = content.rfind("}")
            if start == -1 or end == -1 or end <= start:
                return None
            data = json.loads(content[start:end + 1])
            if not isinstance(data, dict):
                return None

            intent = str(data.get("intent", "unknown")).strip().lower()
            if intent not in ALLOWED_INTENTS:
                intent = "unknown"

            def _to_num(v):
                if v is None or v == "":
                    return None
                try:
                    num = float(v)
                    return int(num) if num >= 0 else None
                except (TypeError, ValueError):
                    return None

            def _to_int(v):
                if v is None or v == "":
                    return None
                try:
                    return int(v)
                except (TypeError, ValueError):
                    return None

            sort_by = data.get("sort_by")
            if sort_by not in ("price", "rating"):
                sort_by = None

            sort_order = data.get("sort_order")
            if sort_order not in ("ascending", "descending"):
                sort_order = None

            compare_indices = data.get("compare_indices")
            if isinstance(compare_indices, list) and len(compare_indices) >= 2:
                try:
                    compare_indices = [int(compare_indices[0]), int(compare_indices[1])]
                except (TypeError, ValueError):
                    compare_indices = None
            else:
                compare_indices = None

            return {
                "intent": intent,
                "category": str(data["category"]).strip() if data.get("category") else None,
                "brand": str(data["brand"]).strip() if data.get("brand") else None,
                "min_price": _to_num(data.get("min_price")),
                "max_price": _to_num(data.get("max_price")),
                "sort_by": sort_by,
                "sort_order": sort_order,
                "product_id": _to_int(data.get("product_id")),
                "product_name": str(data["product_name"]).strip() if data.get("product_name") else None,
                "item_index": _to_int(data.get("item_index")),
                "compare_indices": compare_indices,
                "keywords": str(data["keywords"]).strip() if data.get("keywords") else None,
                "requires_clarification": bool(data.get("requires_clarification", False)),
                "clarification_question": str(data["clarification_question"]).strip() if data.get("clarification_question") else None,
                "source": "ollama",
            }
        except Exception:
            return None
