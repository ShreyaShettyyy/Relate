"""
Machine Learning Intent Classifier for Relate (LuxStore).
Uses TF-IDF Vectorization (unigrams + bigrams) + Logistic Regression
to classify natural-language shopping queries into structured intents
when local Ollama AI is unavailable, and reports real cross-validated metrics.
"""

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.model_selection import StratifiedKFold, cross_val_score
import numpy as np


TRAINING_SAMPLES = [
    # greeting (10)
    ("hello", "greeting"),
    ("hi relate", "greeting"),
    ("hey there", "greeting"),
    ("good morning", "greeting"),
    ("good evening", "greeting"),
    ("good afternoon", "greeting"),
    ("hi assistant", "greeting"),
    ("hey relate hello", "greeting"),
    ("hello there", "greeting"),
    ("who are you", "greeting"),
    # help (10)
    ("help me", "help"),
    ("what can you do", "help"),
    ("how do i use this assistant", "help"),
    ("what commands do you support", "help"),
    ("help me shop", "help"),
    ("how does this work", "help"),
    ("guide me", "help"),
    ("what features do you have", "help"),
    ("show help options", "help"),
    ("can you assist me", "help"),
    # search_products (16)
    ("show me smartphones under 20000", "search_products"),
    ("find a phone with a good camera", "search_products"),
    ("i have a budget of 50000 and need a laptop for programming", "search_products"),
    ("search for wireless headphones", "search_products"),
    ("show me luxury evening dresses", "search_products"),
    ("find running shoes", "search_products"),
    ("looking for a dslr camera", "search_products"),
    ("show me rolex watches", "search_products"),
    ("find designer handbags", "search_products"),
    ("show me laptops", "search_products"),
    ("find smartphones", "search_products"),
    ("search gaming monitor", "search_products"),
    ("show me bluetooth speakers", "search_products"),
    ("find silk sarees under 40000", "search_products"),
    ("looking for men tailored suits", "search_products"),
    ("show me diamond jewelry", "search_products"),
    # recommend_products (12)
    ("suggest wireless headphones", "recommend_products"),
    ("recommend best laptops for work", "recommend_products"),
    ("suggest a gift for a wedding", "recommend_products"),
    ("what should i buy for a gym workout", "recommend_products"),
    ("recommend a perfume for date night", "recommend_products"),
    ("what products did you recommend earlier", "recommend_products"),
    ("suggest something nice for a birthday", "recommend_products"),
    ("recommend a gift for anniversary", "recommend_products"),
    ("suggest outfits for a party", "recommend_products"),
    ("what do you recommend for travel", "recommend_products"),
    ("which products did you suggest before", "recommend_products"),
    ("recommend top rated watches", "recommend_products"),
    # filter_products (11)
    ("only show samsung products", "filter_products"),
    ("filter by apple", "filter_products"),
    ("only samsung phones", "filter_products"),
    ("under 30000 only", "filter_products"),
    ("show only sony", "filter_products"),
    ("filter fashion items under 15000", "filter_products"),
    ("only apple laptops", "filter_products"),
    ("filter by nike", "filter_products"),
    ("only show under 10000", "filter_products"),
    ("narrow down to rolex", "filter_products"),
    ("show only oppo", "filter_products"),
    # sort_products (11)
    ("show me something cheaper", "sort_products"),
    ("cheapest laptops first", "sort_products"),
    ("sort by lowest price", "sort_products"),
    ("sort by highest rating", "sort_products"),
    ("show the most expensive ones", "sort_products"),
    ("something more affordable", "sort_products"),
    ("sort price low to high", "sort_products"),
    ("sort price high to low", "sort_products"),
    ("show cheaper options", "sort_products"),
    ("order by best rating", "sort_products"),
    ("less expensive please", "sort_products"),
    # compare_products (11)
    ("compare the first and second products", "compare_products"),
    ("compare product 1 and product 2", "compare_products"),
    ("which one has better specifications", "compare_products"),
    ("compare these two phones", "compare_products"),
    ("difference between the first and second", "compare_products"),
    ("compare first and third", "compare_products"),
    ("which is better between the two", "compare_products"),
    ("compare them side by side", "compare_products"),
    ("which one is better", "compare_products"),
    ("compare the top two", "compare_products"),
    ("compare specs of first and second", "compare_products"),
    # product_details (10)
    ("tell me more about the first product", "product_details"),
    ("what are the specifications of this laptop", "product_details"),
    ("show details for the second one", "product_details"),
    ("what is the price and rating of iphone 13 pro", "product_details"),
    ("tell me about the third product", "product_details"),
    ("open product details", "product_details"),
    ("describe the first item", "product_details"),
    ("what is the price of this product", "product_details"),
    ("show specs for the first one", "product_details"),
    ("details of midnight silk evening gown", "product_details"),
    # add_to_cart (12)
    ("add iphone 13 pro to cart", "add_to_cart"),
    ("add the second product to my cart", "add_to_cart"),
    ("add this to my cart", "add_to_cart"),
    ("put midnight silk evening gown in my bag", "add_to_cart"),
    ("add the first one to cart", "add_to_cart"),
    ("buy this item", "add_to_cart"),
    ("add the third item to cart", "add_to_cart"),
    ("add to cart", "add_to_cart"),
    ("put the first product in cart", "add_to_cart"),
    ("add it to my bag", "add_to_cart"),
    ("add second one to cart", "add_to_cart"),
    ("please add this product to cart", "add_to_cart"),
    # remove_from_cart (10)
    ("remove this product from my cart", "remove_from_cart"),
    ("delete iphone from cart", "remove_from_cart"),
    ("remove the second item from my cart", "remove_from_cart"),
    ("take this out of my bag", "remove_from_cart"),
    ("remove from cart", "remove_from_cart"),
    ("delete this item from cart", "remove_from_cart"),
    ("remove the first product from cart", "remove_from_cart"),
    ("drop this from my bag", "remove_from_cart"),
    ("remove last item from cart", "remove_from_cart"),
    ("delete from my shopping bag", "remove_from_cart"),
    # view_cart (12)
    ("show my cart", "view_cart"),
    ("view my cart", "view_cart"),
    ("show my cart total", "view_cart"),
    ("what is in my shopping bag", "view_cart"),
    ("view cart and order the product", "view_cart"),
    ("proceed to checkout", "view_cart"),
    ("open my cart", "view_cart"),
    ("how much is my cart total", "view_cart"),
    ("check my bag", "view_cart"),
    ("order the product", "view_cart"),
    ("place my order", "view_cart"),
    ("show cart items and total", "view_cart"),
    # follow_up (10)
    ("show me another one", "follow_up"),
    ("any other brand", "follow_up"),
    ("tell me more", "follow_up"),
    ("anything else", "follow_up"),
    ("show more results", "follow_up"),
    ("next options", "follow_up"),
    ("what else do you have", "follow_up"),
    ("more like this", "follow_up"),
    ("show other choices", "follow_up"),
    ("another option please", "follow_up"),
]


class MLIntentClassifier:
    """TF-IDF + Logistic Regression intent classifier with real cross-validation metrics."""

    def __init__(self):
        self.pipeline = Pipeline([
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), lowercase=True, sublinear_tf=True)),
            ("clf", LogisticRegression(max_iter=1000, C=5.0, random_state=42)),
        ])
        self.metrics = {}
        self._train()

    def _train(self):
        texts = [t for t, _ in TRAINING_SAMPLES]
        labels = [y for _, y in TRAINING_SAMPLES]
        self.pipeline.fit(texts, labels)

        try:
            skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
            scores = cross_val_score(self.pipeline, texts, labels, cv=skf, scoring="accuracy")
            self.metrics = {
                "algorithm": "TF-IDF (1-2 ngrams) + LogisticRegression",
                "num_samples": len(texts),
                "num_intents": len(set(labels)),
                "cv_folds": 5,
                "cv_accuracy_mean": round(float(np.mean(scores)), 4),
                "cv_accuracy_std": round(float(np.std(scores)), 4),
            }
        except Exception:
            self.metrics = {"algorithm": "TF-IDF + LogisticRegression", "num_samples": len(texts)}

    def predict(self, query: str, min_confidence: float = 0.20) -> dict:
        """Predict intent and probability confidence for a user query."""
        q = (query or "").strip()
        if not q:
            return {"intent": "unknown", "confidence": 0.0}

        probs = self.pipeline.predict_proba([q])[0]
        classes = self.pipeline.classes_
        best_idx = int(np.argmax(probs))
        best_intent = str(classes[best_idx])
        confidence = float(probs[best_idx])

        if confidence < min_confidence:
            return {"intent": "unknown", "confidence": round(confidence, 4)}

        return {"intent": best_intent, "confidence": round(confidence, 4)}
