"""Small latent semantic index trained in memory on each permitted bilingual corpus."""

from functools import lru_cache
from typing import Any

from .evidence import documents, tokens


@lru_cache(maxsize=4)
def train(case_id: str) -> Any:
    import numpy as np

    docs = documents(case_id)
    corpus = [
        tokens(d["section"] + " " + d["excerpt"] + " " + d["keywords"]) for d in docs.values()
    ]
    vocab = {w: i for i, w in enumerate(sorted({w for row in corpus for w in row}))}
    counts = np.zeros((len(corpus), len(vocab)))
    for i, words in enumerate(corpus):
        for w in words:
            counts[i, vocab[w]] += 1
    weights = 1 + np.log((1 + len(docs)) / (1 + (counts > 0).sum(axis=0)))
    matrix = np.log1p(counts) * weights
    matrix /= np.linalg.norm(matrix, axis=1, keepdims=True)
    # Retain ten latent dimensions from this twelve-section corpus.
    basis = np.linalg.svd(matrix, full_matrices=False)[2][:10].T
    vectors = matrix @ basis
    vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)
    return list(docs), vocab, weights, basis, vectors


def nearest(case_id: str, query: str) -> list[str]:
    import numpy as np

    ids, vocab, weights, basis, vectors = train(case_id)
    indices = [vocab[t] for t in tokens(query) if t in vocab]
    if not indices:
        return []
    vector = (np.log1p(np.bincount(indices, minlength=len(vocab))) * weights) @ basis
    scores = vectors @ vector / max(float(np.linalg.norm(vector)), 1e-12)
    return [ids[i] for i in np.argsort(-scores, kind="stable") if scores[i] > 0.12]
