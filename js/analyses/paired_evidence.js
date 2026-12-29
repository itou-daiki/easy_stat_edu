import { escapeHtml, bilingualHtml } from '../utils.js';
import { getLocale } from '../i18n.js';
import { repeatedIdentifier } from '../utils/survey_records.js';

const choose = (ja, en) => getLocale() === 'en' ? en : ja;
export const signed = n => (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(n).toFixed(2);

export function pairingError(data) {
    const issue = repeatedIdentifier(data);
    if (!issue) return '';
    const { key, first, next } = issue;
    return choose(`「${key}」が${first}行目と${next}行目で重複しています。1人1行か原票を確認して読み直してください。`,
        `“${key}” repeats in rows ${first} and ${next}. Check that there is one row per person and reload.`);
}

function reason(row, key, ranked) {
    if (row.used) return ranked && row.a === row.b
        ? choose('差0・順位から除外', 'Zero difference, omitted from ranks')
        : choose('使用', 'Included');
    if (row.reason === 'blank') return choose(`${key}が空欄`, `Missing ${key}`);
    if (row.reason) return row.left
        ? choose('ファイル2に該当なし', 'No match in file 2')
        : choose('ファイル1に該当なし', 'No match in file 1');
    return row.missing.map(({name, marker}) =>
        `${name} · ${marker || choose('空欄', 'blank')}`).join(' / ');
}

function auditRows({ records, key, before, after }, ranked) {
    const columns = key ? [choose('ファイル1の行','File 1 row'), choose('ファイル2の行','File 2 row')]
        : [choose('表の行','Row')];
    const header = [...columns, before, after, `${before} − ${after}`, choose('扱い','Status')];
    const body = records.map(row => [
        ...(key ? [row.left, row.right] : [row.line]), row.a, row.b,
        row.used ? Number((row.a - row.b).toPrecision(14)) : null, reason(row, key, ranked)
    ]);
    return [header, ...body];
}

function saveAudit(rows) {
    const safe = rows.map(row => row.map(cell =>
        typeof cell === 'string' && /^\s*[=+@-]/.test(cell) ? "'" + cell : cell));
    const csv = XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(safe));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'paired_rows.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function renderPairEvidence(container, audit, ranked = false) {
    const { before, after, key, records, used } = audit;
    const n = used.length;
    const delta = n ? signed(used.reduce((sum, row) => sum + (row.a - row.b), 0) / n) : '';
    const difference = `${escapeHtml(before)} − ${escapeHtml(after)}`;
    const summary = document.createElement('div');
    summary.className = 'pair-summary';
    const count = bilingualHtml(`${n}組を使用・${records.length - n}件を除外`, `${n} complete pairs, ${records.length - n} excluded`);
    const label = ranked || !n ? difference :
        bilingualHtml(`平均差（${difference}）${delta}`, `Mean difference (${difference}) ${delta}`);
    const match = key
        ? bilingualHtml(`「${escapeHtml(key)}」で照合`, `Matched by “${escapeHtml(key)}”`)
        : bilingualHtml('同じ行を1組として集計', 'Paired by row');
    summary.innerHTML = `<strong>${label}</strong><div>${match}　${count}</div>
        <details class="pair-trace" data-local-only>
            <summary>${bilingualHtml('元の行・差・除外理由を確認', 'Check rows, differences and exclusions')}</summary>
            <button type="button" class="pair-csv btn btn-outline-secondary">${bilingualHtml('照合表を保存（CSV）','Save audit (CSV)')}</button>
            <ol tabindex="0"></ol>
        </details>`;
    const details = summary.querySelector('details');
    const list = details.querySelector('ol');
    // Only materialize row-level information when requested. No ID values or names.
    details.addEventListener('toggle', () => {
        if (!details.open || list.childElementCount) return;
        // A short phone viewport should show the exceptions immediately.
        // Keep the CSV in source order for line-by-line checks.
        const ordered = records.filter(row => !row.used).concat(used);
        list.innerHTML = ordered.map(row => {
            const source = key
                ? choose(`ファイル1 ${row.left ? row.left + '行目' : '—'} / ファイル2 ${row.right ? row.right + '行目' : '—'}`, `File 1: ${row.left ?? '—'} / File 2: ${row.right ?? '—'}`)
                : choose(`${row.line}行目`, `Row ${row.line}`);
            const value = row.used ? `${row.a} − (${row.b}) = ${signed(row.a - row.b)}` : choose('除外', 'Excluded');
            return `<li><span>${source}</span> <span>${value}</span> <b>${escapeHtml(reason(row, key, ranked))}</b></li>`;
        }).join('');
    });
    details.querySelector('button').onclick = () => saveAudit(auditRows(audit, ranked));
    container.append(summary);
}
