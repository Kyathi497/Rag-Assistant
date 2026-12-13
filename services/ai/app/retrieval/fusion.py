"""Merges the vector ranking and the full-text ranking into one."""

from collections.abc import Hashable, Sequence


def reciprocal_rank_fusion[K: Hashable](
    rankings: Sequence[Sequence[K]], k: int = 60
) -> list[tuple[K, float]]:
    """Each item scores 1 / (k + rank) in every list it appears in; the scores add up.

    Ranks, not raw scores, are combined because cosine distance and ts_rank
    are on different scales. An item found by both searches rises to the top.
    Returns (item, score) sorted best first; ties keep first-seen order.
    """
    scores: dict[K, float] = {}
    for ranking in rankings:
        for rank, item in enumerate(ranking, start=1):
            scores[item] = scores.get(item, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda pair: pair[1], reverse=True)
