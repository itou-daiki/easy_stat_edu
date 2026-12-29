import test from 'node:test';
import assert from 'node:assert/strict';
import { exactRankP } from '../../js/utils/rank_permutation.js';

// Independent oracle: enumerate every subset, including repeated scores.
// With no fixed group size a subset denotes positive signs.
test('exact tails agree with enumeration for all allocations, ties and reversed labels', () => {
    for (const ranks of [[1], [1.5, 1.5], [1, 2.5, 2.5, 4, 5], [2, 2, 2, 4.5, 4.5, 6], [1, 2, 3, 4, 5, 6, 7]]) {
        const subsets = Array.from({ length: 2 ** ranks.length }, (_, mask) =>
            ranks.filter((_, index) => (mask & 2 ** index) !== 0));
        for (let k = 0; k < ranks.length; k++) {
            const sums = subsets.filter(group => !k || group.length === k)
                .map(group => group.reduce((sum, rank) => sum + rank, 0));
            for (const observed of new Set(sums)) {
                const lower = sums.filter(sum => sum <= observed).length;
                const upper = sums.filter(sum => sum >= observed).length;
                const expected = Math.min(1, 2 * Math.min(lower, upper) / sums.length);
                assert.equal(exactRankP(ranks, observed, k || null), expected);
                const complement = ranks.reduce((sum, rank) => sum + rank, 0) - observed;
                assert.equal(exactRankP([...ranks].reverse(), complement, k ? ranks.length - k : null), expected);
            }
        }
    }
});

test('exact calculation includes the upper limit and delegates larger inputs', () => {
    const ranks = Array.from({ length: 30 }, (_, i) => i + 1);
    assert.equal(exactRankP(ranks, 0), 2 / 2 ** 30);
    assert.equal(exactRankP(ranks, 120, 15), 2 / 155117520);
    assert.equal(exactRankP([...ranks, 31], 0), null);
});
