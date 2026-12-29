import { bindContingencyInputs, denominatorInfo, excludedRowsHtml } from './contingency_view.js';
// ==========================================
// クロス集計 (Cross Tabulation)
// ==========================================
import { renderDataOverview, createVariableSelector, createAnalysisButton, createPlotlyConfig, getAcademicLayout, buildContingencyTable, contingencyHeatmap, escapeHtml } from '../utils.js';
import { bilingualHtml, translateText } from '../i18n.js';

// ==========================================
// Core Calculation
// ==========================================

const modeLabels = { count: '度数', 'row-pct': '行%', 'col-pct': '列%', 'total-pct': '全体%' };

function modeTitle(mode, rowVar, colVar) {
    if (mode === 'row-pct' || mode === 'col-pct') {
        const row = mode === 'row-pct';
        const name = escapeHtml(row ? rowVar : colVar);
        return bilingualHtml(`${name}ごと（${modeLabels[mode]}）`, `By ${name} (${row ? 'row' : 'column'} %)`);
    }
    return translateText(modeLabels[mode]);
}

function crossDisplay(table, mode) {
    const { observed, rowKeys, colKeys, rowTotals, colTotals, total, rowVar, colVar } = table;
    // Marginal percentages use the same rule as interior cells. For example,
    // the bottom row of a row-% table has all valid records as its base.
    const counts = observed.map((row, i) => [...row, rowTotals[i]]);
    counts.push([...colTotals, total]);
    const base = (i, j) => mode === 'row-pct' ? rowTotals[i] ?? total
        : mode === 'col-pct' ? colTotals[j] ?? total : total;
    const values = mode === 'count' ? counts : counts.map((row, i) =>
        row.map((n, j) => 100 * n / base(i, j)));
    const format = n => mode === 'count' ? String(n) : n.toFixed(1) + '%';
    const z = values.slice(0, -1).map(row => row.slice(0, -1));
    const sum = translateText('合計');
    const label = translateText(modeLabels[mode]);
    const fractions = mode === 'count' ? [] : counts.map((row, i) =>
        row.map((n, j) => `${n} / ${base(i, j)}`));
    const columns = colKeys.map((key, j) => mode === 'col-pct' ? `${key} (n=${colTotals[j]})` : key);
    const groups = rowKeys.map((key, i) => mode === 'row-pct' ? `${key} (n=${rowTotals[i]})` : key);
    const rows = [
        [`${rowVar} ＼ ${colVar} (${label} N=${total})`, ...columns, sum],
        ...values.map((row, i) => [groups[i] ?? sum, ...row.map(format)])
    ];
    return { rows, z, label, fractions };
}

function renderTable({ rows, z, fractions }) {
    const headers = rows[0].map(cell => `<th>${escapeHtml(cell)}</th>`).join('');
    const body = rows.slice(1).map((row, i) => {
        const highest = z[i]?.reduce((max, n) => Math.max(max, n), 0);
        return `<tr>${row.map((cell, j) => {
            const highlight = !fractions.length && highest > 0 && z[i][j - 1] === highest;
            const fraction = fractions[i]?.[j - 1];
            const detail = fraction ? ` data-fraction="${fraction}" aria-label="${cell} (${fraction})"` : '';
            return j === 0 ? `<th scope="row">${escapeHtml(cell)}</th>`
                : `<td${detail}${highlight ? ' class="row-maximum"' : ''}>${escapeHtml(cell)}</td>`;
        }).join('')}</tr>`;
    }).join('');
    return `<div class="table-container" style="overflow-x: auto;">
        <table class="table crosstab-values"><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>
    </div>`;
}

function downloadCSV(rows, filename) {
    // Preserve commas, quotes and line breaks. Category names are text, never spreadsheet formulas.
    const safeRows = rows.map(row => row.map(cell =>
        typeof cell === 'string' && /^\s*[=+@-]/.test(cell) ? "'" + cell : cell));
    const csv = XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(safeRows));
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename + '.csv';
    a.click();
    URL.revokeObjectURL(url);
}

function plotHeatmap({ rowKeys, colKeys, rowVar, colVar }, { z, label, fractions }, mode) {
    const trace = contingencyHeatmap(z, rowKeys, colKeys, modeLabels[mode], mode !== 'count');
    if (fractions.length) {
        trace.customdata = fractions.slice(0, -1).map(row => row.slice(0, -1));
        trace.hovertemplate = '%{y} × %{x}<br>%{z:.1f}% (%{customdata})<extra></extra>';
    }
    const layout = getAcademicLayout({
        title: { text: `${rowVar} × ${colVar} (${label})`, font: { size: 14 } },
        xaxis: { title: colVar, type: 'category' },
        yaxis: { title: rowVar, type: 'category', autorange: 'reversed' },
        margin: { l: 66, b: 68, r: 36, t: 50 }
    });
    Plotly.newPlot('crosstab-heatmap', [trace], layout, createPlotlyConfig('クロス集計', [rowVar, colVar, label]));
}
function runCrossTabulation(cases) {
    const { rowVar, colVar } = cases;

    if (!rowVar || !colVar) { alert('行変数と列変数を選択してください'); return; }
    if (rowVar === colVar) { alert('異なる変数を選択してください'); return; }

    const table = buildContingencyTable(cases.validRows, rowVar, colVar);
    if (table.total === 0 || table.rowKeys.length === 0 || table.colKeys.length === 0) {
        document.querySelector('.contingency-options').insertAdjacentHTML('beforeend', excludedRowsHtml(cases));
        alert('集計できる行がありません。空欄や無回答を確認してください。');
        return;
    }
    const tableData = { ...table, rowVar, colVar };

    const container = document.getElementById('crosstab-results');

    let currentMode = 'count';

    const renderAll = () => {
        const display = crossDisplay(tableData, currentMode);
        container.innerHTML = `
            <div class="crosstab-output">
                <h4 style="color: #1e90ff; margin-bottom: 1rem; font-weight: bold;">
                    <i class="fas fa-th"></i> クロス集計表: ${escapeHtml(rowVar)} × ${escapeHtml(colVar)}
                </h4>

                <div style="margin-bottom: 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
                    ${Object.keys(modeLabels).map(mode => `
                        <button type="button" id="crosstab-mode-${mode}" aria-pressed="${mode === currentMode}"
                            class="btn ${mode === currentMode ? 'btn-primary' : 'btn-outline-secondary'}">${modeTitle(mode, rowVar, colVar)}</button>`).join('')}
                    <button id="crosstab-download-btn" class="btn btn-outline-secondary" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem; margin-left: auto;">
                        <i class="fas fa-download"></i> CSV
                    </button>
                </div>

                ${denominatorInfo(cases, table, currentMode)}
                <div id="crosstab-table-container">
                    ${renderTable(display)}
                </div>

                <div id="crosstab-heatmap" style="margin-top: 1.5rem;"></div>
            </div>
        `;

        // Mode buttons
        Object.keys(modeLabels).forEach(m => {
            const button = document.getElementById(`crosstab-mode-${m}`);
            button.addEventListener('click', () => {
                currentMode = m;
                renderAll();
                document.getElementById(`crosstab-mode-${m}`).focus({ preventScroll: true });
            });
        });

        // Download
        document.getElementById('crosstab-download-btn').addEventListener('click', () => {
            downloadCSV(display.rows, `cross_tabulation_${rowVar}_${colVar}_${currentMode}`);
        });

        // Heatmap
        plotHeatmap(tableData, display, currentMode);
    };

    renderAll();
    document.getElementById('crosstab-analysis-results').style.display = 'block';
}

// ==========================================
// Render
// ==========================================

export function render(container, currentData, characteristics, preset) {
    const { categoricalColumns } = characteristics;

    container.innerHTML = `
        <div class="crosstab-container">
            <div class="analysis-title">
                <h3>クロス集計</h3>
                <p>行と列に使う項目を選び、組み合わせごとの人数や割合を表にします。</p>
            </div>

            <!-- 概要 -->
            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note">
                        <strong><i class="fas fa-lightbulb"></i> クロス集計とは？</strong>
                        <p>2つのカテゴリ変数（例: 学年と部活動）の組合せごとに人数を数えて表にまとめることです。変数間の関係パターンを素早く把握できます。</p>
                    </div>
                    <h4>表示モード</h4>
                    <ul>
                        <li><strong>度数:</strong> 各セルの人数（頻度）を表示</li>
                        <li><strong>行%:</strong> 各行内での割合（行合計=100%）</li>
                        <li><strong>列%:</strong> 各列内での割合（列合計=100%）</li>
                        <li><strong>全体%:</strong> 集計に使った全件に対する割合（全体=100%）</li>
                    </ul>
                </div>
            </div>

            <!-- データ概要 -->
            <div id="crosstab-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <!-- 設定 -->
            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                <div id="crosstab-row-container" style="margin-bottom: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
                <div id="crosstab-col-container" style="margin-bottom: 1.5rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
                <div class="contingency-options"></div>
                <div id="crosstab-run-container"></div>
            </div>

            <!-- 結果 -->
            <div id="crosstab-analysis-results" style="display: none;">
                <div id="crosstab-results"></div>
            </div>
        </div>
    `;

    renderDataOverview('#crosstab-data-overview', currentData, characteristics, { initiallyCollapsed: true });

    createVariableSelector('crosstab-row-container', categoricalColumns, 'crosstab-row-var', {
        label: '<i class="fas fa-arrows-alt-v"></i> 行変数:',
        multiple: false
    });

    createVariableSelector('crosstab-col-container', categoricalColumns, 'crosstab-col-var', {
        label: '<i class="fas fa-arrows-alt-h"></i> 列変数:',
        multiple: false
    });

    const readCases = bindContingencyInputs(container, currentData, 'crosstab-', preset);
    createAnalysisButton('crosstab-run-container', '集計を実行', () => runCrossTabulation(readCases()), { id: 'run-crosstab-btn' });
}
