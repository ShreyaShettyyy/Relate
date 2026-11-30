"""
Session-Isolated Conversation Memory Service for Relate (LuxStore).
Maintains per-user/session shopping context (category, brand, budget,
last recommended products, selected product, and history) without mixing users.
"""

import time


class ConversationMemoryService:
    """In-memory session store with TTL cleanup and strict user/session isolation."""

    def __init__(self, max_history: int = 12, ttl_seconds: int = 7200):
        self._sessions = {}
        self.max_history = max_history
        self.ttl_seconds = ttl_seconds

    def _cleanup_expired(self):
        now = time.time()
        expired = [k for k, v in self._sessions.items() if (now - v.get("updated_at", 0)) > self.ttl_seconds]
        for k in expired:
            del self._sessions[k]

    def get_session(self, session_key: str) -> dict:
        self._cleanup_expired()
        key = str(session_key or "anonymous").strip()
        if key not in self._sessions:
            self._sessions[key] = {
                "category": None,
                "brand": None,
                "min_price": None,
                "max_price": None,
                "sort_by": None,
                "sort_order": None,
                "last_recommended_products": [],
                "selected_product": None,
                "previous_intent": None,
                "history": [],
                "updated_at": time.time(),
            }
        return self._sessions[key]

    def update_context(self, session_key: str, **kwargs):
        sess = self.get_session(session_key)
        for k, v in kwargs.items():
            if k in sess:
                sess[k] = v
        sess["updated_at"] = time.time()

    def append_turn(self, session_key: str, user_query: str, assistant_reply: str, intent: str):
        sess = self.get_session(session_key)
        sess["history"].append({
            "user": user_query,
            "assistant": assistant_reply,
            "intent": intent,
            "timestamp": time.time(),
        })
        if len(sess["history"]) > self.max_history:
            sess["history"] = sess["history"][-self.max_history:]
        sess["previous_intent"] = intent
        sess["updated_at"] = time.time()

    def clear_session(self, session_key: str):
        key = str(session_key or "anonymous").strip()
        if key in self._sessions:
            del self._sessions[key]
