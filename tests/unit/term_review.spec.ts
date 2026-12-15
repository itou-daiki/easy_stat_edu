import { test, expect } from '@playwright/test';
import {
    normalizeToken, buildAnalyzedItem, createIntlSegmenterTokenizer, computeTermMetrics, buildCooccurrenceEdges
} from '../../js/analyses/text_mining/helpers.js';
import { indexTerms, suggestPairs, groupTerms } from '../../js/analyses/text_mining/vocabulary.js';

const tokenizer = createIntlSegmenterTokenizer();
function extract(lines: string[]) {
    return lines.map((text, id) => buildAnalyzedItem({ text, id, category: id % 2 }, tokenizer, {}));
}

test('preserves long vowels and proposes only present terms without merging them', () => {
    expect(normalizeToken('「コンピューター」')).toBe('コンピューター');
    const items = extract(['部活動 部活 部活。コンピューター コンピュータ。', 'キレイ きれい。', '友達 友だち 数学 英語。']);
    const index = indexTerms(items);
    const pairs = suggestPairs(index).map(({terms}) => [...terms].sort());
    expect(pairs).toEqual(expect.arrayContaining([
        ['部活動','部活'].sort(), ['友達','友だち'].sort(), ['キレイ','きれい'].sort(),
        ['コンピュータ','コンピューター'].sort()
    ]));
    expect(pairs).not.toContainEqual(['数学','英語'].sort());
    expect(pairs.flat().every(term => index.has(term))).toBe(true);
    expect(groupTerms(items, [])).toBe(items);
    expect(index.get('部活').count).toBe(2);
    expect(index.get('部活動').count).toBe(1);
});

test('grouping conserves occurrences, counts the union of documents and preserves source sentences', () => {
    const lines = ['部活と部活動。友達と部活。', '部活動 友達', '友達'];
    const items = extract(lines);
    const grouped = groupTerms(items, [['部活動', '部活']]);
    expect(grouped.map(item => item.text)).toEqual(lines);
    expect(grouped[0].tokens.map(token => token.surface)).toEqual(['部活','部活動','友達','部活']);
    expect(items[0].terms).toContain('部活');
    const metrics = computeTermMetrics(grouped.map(item => item.terms));
    expect(metrics.termFreq['部活動']).toBe(4);
    expect(metrics.termDf['部活動']).toBe(2);
    const sentences = grouped.flatMap(item => item.sentences.map(s => s.terms));
    const edges = buildCooccurrenceEdges(sentences, ['友達', '部活動']);
    expect(edges).toHaveLength(1);
    expect(edges[0].weight).toBeCloseTo(2 / 4);
    for (let mask = 0; mask < 64; mask++) {
        const subset = [0,1,2].map(i => [mask >> (2*i) & 1 ? '部活' : '', mask >> (2*i+1) & 1 ? '部活動' : ''].join(' ').trim());
        const next = groupTerms(extract(subset), [['部活動','部活']]);
        const counts = computeTermMetrics(next.map(item => item.terms));
        expect(counts.termFreq['部活動'] ?? 0).toBe([...mask.toString(2)].filter(ch => ch === '1').length);
        expect(counts.termDf['部活動'] ?? 0).toBe(subset.filter(Boolean).length);
        expect(groupTerms(next, [['部活動','部活']])).toEqual(next);
    }
});
