import assert from 'node:assert/strict';
import test from 'node:test';
import { rememberSourceRow } from '../../js/utils/contingency_rows.js';
import {
    pairedRecords, rememberJoin, repeatedIdentifier, responseColumns, setResponsePolicy
} from '../../js/utils/survey_records.js';

test('each pair uses just its complete rows in either order, retaining zeros and worksheet gaps', () => {
    const cells = [-7, 0, 0.4, 22, null, undefined, '', ' 無回答 ', '未回答'];
    const rows = cells.flatMap(a => cells.map(b => ({ a, b, other: null })));
    rows.forEach((r, i) => rememberSourceRow(r, 4 + 2 * i));
    const original = structuredClone(rows);
    const policy = responseColumns(rows);
    for (const enabled of [true, false, true, false]) {
        setResponsePolicy(policy, enabled);
        const ab = pairedRecords(rows, 'a', 'b');
        const ba = pairedRecords(rows, 'b', 'a');
        assert.equal(ab.used.length, 16);
        assert.equal(ab.records.length, rows.length);
        assert.deepEqual(ab.used.map(r => [r.line, r.b, r.a]), ba.used.map(r => [r.line, r.a, r.b]));
        ab.records.forEach((r, i) => {
            assert.equal(r.line, 4 + 2 * i);
            assert.equal(r.used, typeof original[i].a === 'number' && typeof original[i].b === 'number');
            assert.equal(r.missing.length, Number(!Number.isFinite(r.a)) + Number(!Number.isFinite(r.b)));
        });
        if (enabled) assert.equal(ab.records[7].missing[0].marker, '無回答');
        else assert.deepEqual(rows, original);
    }
});

test('IDs, padded codes and free responses stay literal; join coordinates stay out of serialized rows', () => {
    const rows = [
        { ID:'01', group:'01', essay:'3', score:'0' },
        { ID:'1', group:'未回答', essay:'回答なし', score:'無回答' },
        { ID:'未回答', group:'0', essay:'無回答', score:'2' }
    ];
    const serialized = JSON.stringify(rows);
    assert.deepEqual([...responseColumns(rows).keys()], ['score']);
    assert.equal(repeatedIdentifier(rows), null);
    rememberJoin(rows, 'ID', [{left:3,right:6},{left:4,right:2},{left:7,right:3}],
        [{right:4,reason:'blank'},{left:6,reason:'left'}]);
    const audit = pairedRecords(rows, 'score', 'group');
    assert.equal(audit.records.length, 5);
    assert.equal(audit.records[1].right, 2);
    assert.equal(audit.records[3].reason, 'blank');
    assert.equal(JSON.stringify(rows), serialized);
    assert.equal(pairedRecords(structuredClone(rows), 'score','group').records.length, 3);
    rows[2].ID=' 1 ';
    assert.deepEqual(repeatedIdentifier(rows), { key:'ID', first:3, next:4 });
});
