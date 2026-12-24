import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';

function run(...args) {
    return spawnSync(process.execPath, ['scripts/check_ai_evidence.mjs', '--json', ...args], {
        cwd: new URL('../../', import.meta.url),
        encoding: 'utf8'
    });
}

test('the offline check counts each explanation once and separates human review', () => {
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const { current } = JSON.parse(result.stdout);
    assert.equal(current.cases.length, 14);
    assert.equal(new Set(current.cases.map(row => row.id)).size, 14);
    assert.deepEqual(current.summary, {
        correct: 4, falseAlarms: 0, errors: 8, detected: 8, humanReview: 2
    });
    assert.deepEqual(current.cases.filter(row => row.humanReview).map(row => row.id), ['direction', 'causality']);
});

test('an explicit comparison uses exactly the 14 cases on both revisions', () => {
    const result = run('--compare');
    const revision = spawnSync('git', ['--no-lazy-fetch', 'cat-file', '-e', 'cd37f55:js/ai_support.js'], {
        cwd: new URL('../../', import.meta.url)
    });
    if (revision.status !== 0) {
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /cd37f55/);
        return;
    }
    assert.equal(result.status, 0, result.stderr);
    const { current, cd37f55 } = JSON.parse(result.stdout);
    assert.deepEqual(cd37f55.cases.map(row => row.id), current.cases.map(row => row.id));
    assert.deepEqual(cd37f55.summary, { correct: 4, falseAlarms: 0, errors: 8, detected: 2, humanReview: 2 });
    assert.deepEqual(cd37f55.cases.filter(row => row.flags.length).map(row => row.id), ['missing-value', 'missing-table']);
});
