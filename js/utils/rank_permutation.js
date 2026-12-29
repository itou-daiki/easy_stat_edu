/**
 * Exact two-sided permutation p for a sum of midranks.
 * With a fixed group size, count allocations of observations to group 1.
 * Without it, count sign assignments to nonzero paired differences.
 * Doubled ranks are integers even with ties. Up to 30 ranks all counts
 * (at most 2^30) are exact and the table stays small in a browser.
 */
export function exactRankP(ranks, observed, groupSize = null) {
    const n = ranks.length;
    if (!n || n > 30) return null;
    const signed = groupSize === null;
    const width = n * (n + 1) + 1;
    const counts = Array.from({ length: (groupSize ?? 0) + 1 }, () => new Float64Array(width));
    counts[0][0] = 1;
    ranks.forEach((rank, index) => {
        const step = 2 * rank;
        // Descend so an observation can only be selected once.
        for (let k = Math.min(index + 1, groupSize ?? 0); k >= (signed ? 0 : 1); k--) {
            const previous = counts[signed ? 0 : k - 1];
            for (let s = width - 1; s >= step; s--) counts[k][s] += previous[s - step];
        }
    });
    let lower = 0, upper = 0, total = 0;
    counts.at(-1).forEach((ways, sum) => {
        if (sum <= 2 * observed) lower += ways;
        if (sum >= 2 * observed) upper += ways;
        total += ways;
    });
    return Math.min(1, 2 * Math.min(lower, upper) / total);
}
