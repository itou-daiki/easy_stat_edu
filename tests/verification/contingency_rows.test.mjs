import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContingencyTable } from '../../js/utils.js';
import { rememberSourceRow, selectCases } from '../../js/utils/contingency_rows.js';
import { expectedFrequencyCheck } from '../../js/utils/method_selector.js';

test('response selection partitions the source exactly once across both axes and both policies', () => {
    const answers = [0, false, 'なし', '不明', '99', '01', '1', '回答なし'];
    const labels = ['無回答', ' 未回答 '];
    const cells = [...answers, ...labels, null, undefined, '', '　 '];
    const records = cells.flatMap(a => cells.map(b => ({ a, b, unused: null })));
    const original = structuredClone(records);
    records.forEach((row, i) => rememberSourceRow(row, 5 + i * 2));
    for (const include of [false, true]) {
        const levels = include ? [...answers, ...labels] : answers;
        const accepted = original.filter(row => levels.includes(row.a) && levels.includes(row.b));
        const omitted = original.flatMap(({a, b}, i) => levels.includes(a) && levels.includes(b) ? [] : [5 + i * 2]);
        for (const [group, answer] of [['a','b'], ['b','a']]) {
            const cases = selectCases(records, group, answer, include);
            assert.deepEqual(cases.validRows, accepted);
            assert.deepEqual(cases.excluded.map(row => row.number), omitted);
            assert.equal(cases.validRows.length + cases.excluded.length, records.length);
            const table = buildContingencyTable(cases.validRows, group, answer);
            const check = expectedFrequencyCheck(cases.validRows, group, answer);
            assert.equal(check.total, accepted.length);
            assert.equal(check.cells, levels.length ** 2);
            assert.equal(table.total, accepted.length);
            assert.deepEqual(table.rowTotals, Array(levels.length).fill(levels.length));
            assert.deepEqual(table.colTotals, table.rowTotals);
            assert.ok(table.observed.flat().every(n => n === 1));
        }
    }
    assert.deepEqual(records, original);
});
