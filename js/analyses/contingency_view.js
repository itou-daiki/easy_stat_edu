import { bilingualHtml, escapeHtml } from '../utils.js';
import { selectCases } from '../utils/contingency_rows.js';

export function nonresponseOption(id, checked) {
    return `<label class="nonresponse-option"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}>
        ${bilingualHtml('「無回答」「未回答」もカテゴリに含める', 'Count “無回答” and “未回答” as categories')}</label>`;
}

// Manual analyses and guided presets use the same controls. A change invalidates
// the whole result, including its explanation, download and chart.
export function bindContingencyInputs(container, data, prefix, preset) {
    const row = container.querySelector(`#${prefix}row-var`);
    const col = container.querySelector(`#${prefix}col-var`);
    const options = container.querySelector('.contingency-options');
    const result = container.querySelector('#crosstab-analysis-results, #analysis-results');
    let includedPair = preset?.includeNonresponse ? new Set([preset.rowVar, preset.colVar]) : null;
    const clear = () => {
        options.querySelector('.excluded-source-rows')?.remove();
        result.style.display = 'none';
        result.querySelector('.result-beginner-explanation')?.remove();
        result.querySelector('#crosstab-results, #chi-results, #fisher-results').replaceChildren();
    };
    const read = () => selectCases(data, row.value, col.value, options.querySelector('input')?.checked);
    const refresh = () => {
        clear();
        options.replaceChildren();
        if (!row.value || !col.value || row.value === col.value) return;
        if (!includedPair?.has(row.value) || !includedPair.has(col.value)) includedPair = null;
        if (read().hasLabels) options.innerHTML = nonresponseOption('include-nonresponse', Boolean(includedPair));
    };
    row.addEventListener('change', refresh);
    col.addEventListener('change', refresh);
    options.addEventListener('change', event => {
        includedPair = event.target.checked ? new Set([row.value, col.value]) : null;
        clear();
    });
    refresh();
    return () => {
        options.querySelector('.excluded-source-rows')?.remove();
        return read();
    };
}

export function excludedRowsHtml({ excluded }) {
    if (!excluded.length) return '';
    const reasons = excluded.map(({number, missing}) => {
        const fields = missing.map(({name, label}) =>
            `${escapeHtml(name)} · ${label || bilingualHtml('空欄', 'blank')}`);
        return `<li>${bilingualHtml(`${number}行目`, `Row ${number}`)}　${fields.join(' / ')}</li>`;
    });
    return `<details class="excluded-source-rows">
        <summary>${bilingualHtml(`除外した${excluded.length}行を確認（元の表の行番号）`,
            `Check ${excluded.length} excluded rows (original row numbers)`)}</summary>
        <ul>${reasons.join('')}</ul>
    </details>`;
}

// On the test screens the percentages would otherwise only appear below
// the test statistics in the APA table. Keep the quick comparison to 2 × 2.
function binaryRates({ rowKeys, colKeys, observed, rowTotals }) {
    if (rowKeys.length !== 2 || colKeys.length !== 2) return '';
    return colKeys.map((key, j) => {
        const rates = rowKeys.map((name, i) => {
            const count = observed[i][j];
            const total = rowTotals[i];
            const pct = (100 * count / total).toFixed(1);
            return `<span>${escapeHtml(name)} ${pct}% (${count}/${total})</span>`;
        });
        return `<p class="response-rates"><strong>${escapeHtml(key)}</strong>　${rates.join('　')}</p>`;
    }).join('');
}

export function denominatorInfo(cases, table, mode) {
    const { rowVar, colVar, validRows, excluded, hasLabels, includeNonresponse } = cases;
    const n = validRows.length;
    const total = n + excluded.length;
    const by = mode === 'col-pct' ? colVar : rowVar;
    const other = by === rowVar ? colVar : rowVar;
    const group = escapeHtml(by);
    const answer = escapeHtml(other);
    const base = bilingualHtml(`${total}行中${n}行を集計。`, `${n} of ${total} rows used. `);
    const scope = hasLabels && includeNonresponse
        ? bilingualHtml('「無回答」「未回答」も含みます。', 'Includes explicit nonresponse categories. ')
        : '';
    let explanation;
    if (mode === 'count') {
        explanation = bilingualHtml('2項目の組み合わせごとの件数です。', 'Counts for each combination of values.');
    } else if (mode === 'total-pct') {
        explanation = bilingualHtml(`全体%の分母は集計に使った${n}件です。`, `Each percentage uses all ${n} included rows.`);
    } else {
        explanation = bilingualHtml(`「${group}」ごとの件数を分母に、「${answer}」の割合を比べます。`,
            `Compare “${answer}” percentages within each “${group}” group.`);
    }
    const lines = [`<p class="denominator-description">${base}${scope}${explanation}</p>`];

    if (!mode) lines.push(binaryRates(table));
    if (excluded.length) {
        const keys = by === rowVar ? table.rowKeys : table.colKeys;
        const totals = by === rowVar ? table.rowTotals : table.colTotals;
        const bases = new Map(keys.map((key, i) => [key, totals[i]]));
        const omitted = new Map();
        for (const { missing, row } of excluded) {
            if (missing.some(field => field.name === by)) continue;
            omitted.set(row[by], (omitted.get(row[by]) || 0) + 1);
        }
        if (omitted.size && mode !== 'total-pct') {
            const counts = Array.from(omitted, ([key, removed]) => {
                const used = bases.get(key) || 0;
                const name = escapeHtml(key);
                return used
                    ? bilingualHtml(`${name}は${used + removed}件中${removed}件を除外`, `${name}: ${removed} of ${used + removed} excluded`)
                    : bilingualHtml(`${name}は全${removed}件で「${answer}」が欠けているため割合を算出できません`,
                        `${name}: “${answer}” is missing in all ${removed} rows, percentage undefined`);
            });
            if (counts.length <= 3) lines.push(`<p>${counts.join(' / ')}</p>`);
            else lines.push(`<details><summary>${bilingualHtml(`${group}別の除外件数`, `Exclusions by ${group}`)}</summary>${counts.join('<br>')}</details>`);
        }
    }
    if (excluded.length || hasLabels) {
        const caution = includeNonresponse && hasLabels
            ? bilingualHtml('無回答も分母に含むため、回答者だけの割合とは異なります。', 'The denominator includes explicit nonresponses, not just respondents.')
            : bilingualHtml('回答や所属が不明な人がいるため、全員の割合はこの表だけでは比べられません。',
                'Some answers or group labels are missing. This table alone cannot compare rates for everyone.');
        lines.push(`<p class="denominator-limit">${caution}</p>`);
    }
    return `<div class="denominator-info">${lines.join('')}${excludedRowsHtml(cases)}</div>`;
}
