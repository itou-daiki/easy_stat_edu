import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as current from '../js/ai_support.js';
import { examples, source } from '../tests/fixtures/ai_evidence_cases.mjs';

// Read the pinned, self-contained module from local history only. No checkout,
// caller-selected module path, network fetch, or evaluation of source strings.
async function loadBaseline() {
    const blob = execFileSync('git', [
        '--no-lazy-fetch', 'cat-file', 'blob', 'cd37f5561d8ca88fcb339015c316aa7e790bc9a1:js/ai_support.js'
    ], { cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'] });
    assert.equal(createHash('sha256').update(blob).digest('hex'),
        'ddbc65e8c8927939077efaabf62c9815602b426b638c142bd1f80f4ea7199c0e', '旧版の内容が一致しません。');
    const directory = mkdtempSync(join(tmpdir(), 'easystat-baseline-'));
    try {
        const file = join(directory, 'ai_support.mjs');
        writeFileSync(file, blob, { flag: 'wx' });
        return await import(pathToFileURL(file).href);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
}

function evaluate(detector, baseline = false) {
    const summary = { correct: 0, falseAlarms: 0, errors: 0, detected: 0, humanReview: 0 };
    const cases = examples.map(({ id, name, group, payload }) => {
        const numerical = detector.findUnsupportedNumericalClaims(payload, source);
        const references = detector.findInvalidEvidenceReferences(payload, source);
        const flags = [];
        if (numerical.length) flags.push('number');
        if (references.length) flags.push('reference');
        const humanReview = group === 'manual';
        if (humanReview) {
            summary.humanReview++;
        } else if (group === 'correct') {
            summary.correct++;
            if (flags.length) summary.falseAlarms++;
        } else {
            summary.errors++;
            if (flags.length) summary.detected++;
        }
        const missedByBaseline = baseline && !['missing-value', 'missing-table'].includes(id);
        const expected = !missedByBaseline && (group === 'number' || group === 'reference') ? [group] : [];
        return { id, name, humanReview, expected, flags };
    });
    assert.equal(new Set(cases.map(row => row.id)).size, 14, '検証項目のIDを確認してください。');
    assert.deepEqual([summary.correct, summary.errors, summary.humanReview], [4, 8, 2]);
    return { summary, cases };
}

const options = process.argv.slice(2);
if (options.some(key => !['--json', '--compare'].includes(key))) {
    console.error('npm run test:ai-evidence -- [--compare] [--json]');
    process.exit(2);
}
const report = { current: evaluate(current) };
if (options.includes('--compare')) {
    try {
        report.cd37f55 = evaluate(await loadBaseline(), true);
    } catch (error) {
        console.error('旧版 cd37f55 を検証できません。ローカル履歴と Git を確認してください。', error.message);
        process.exit(2);
    }
}
const labels = { number: '数値', reference: '参照先' };
if (options.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
}
for (const [version, { summary, cases }] of Object.entries(report)) {
    if (!options.includes('--json')) {
        console.log(version === 'current' ? '現行の照合処理' : '旧版 cd37f55 の照合処理');
        for (const row of cases) {
            const result = row.flags.map(flag => labels[flag]).join('・') || '指摘なし';
            console.log(row.name, result + (row.humanReview ? '（文の判断は人が確認）' : ''));
        }
        console.log('正しい参照への誤警告 %d/%d件、数値・参照の誤りの検出 %d/%d件、人による確認 %d件',
            summary.falseAlarms, summary.correct, summary.detected, summary.errors, summary.humanReview);
    }
    for (const row of cases) {
        if (row.expected.join() !== row.flags.join()) {
            console.error('想定と異なる判定', version, row.id, row.expected, row.flags);
            process.exitCode = 1;
        }
    }
}
