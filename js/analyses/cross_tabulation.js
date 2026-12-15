// ==========================================
// クロス集計 (Cross Tabulation)
// ==========================================
import { renderDataOverview, createVariableSelector, createAnalysisButton, createPlotlyConfig, getAcademicLayout, buildContingencyTable, contingencyHeatmap, escapeHtml } from '../utils.js';
import { translateText } from '../i18n.js';

// ==========================================
// Core Calculation
// ==========================================

const modeLabels = { count: '度数', 'row-pct': '行%', 'col-pct': '列%', 'total-pct': '全体%' };

function crossDisplay(table, mode) {
    const { observed, rowKeys, colKeys, rowTotals, colTotals, total, rowVar, colVar } = table;
    const value = (n, row, col) => {
        if (mode === 'count') return n;
        const base = mode === 'row-pct' ? row : mode === 'col-pct' ? col : total;
        return base ? 100 * n / base : 0;
    };
    const format = n => mode === 'count' ? String(n) : n.toFixed(1) + '%';
    const z = observed.map((row, i) => row.map((n, j) => value(n, rowTotals[i], colTotals[j])));
    const sum = translateText('合計');
    const label = translateText(modeLabels[mode]);
    const rows = [
        [`${rowVar} ＼ ${colVar} (${label})`, ...colKeys, sum],
        ...z.map((row, i) => [rowKeys[i], ...row.map(format), format(value(rowTotals[i], rowTotals[i], total))]),
        [sum, ...colTotals.map(n => format(value(n, total, n))), format(value(total, total, total))]
    ];
    return { rows, z, label };
}

function renderTable({ rows, z }) {
    const headers = rows[0].map(cell => `<th>${escapeHtml(cell)}</th>`).join('');
    const body = rows.slice(1).map((row, i) => {
        const highest = z[i]?.reduce((max, n) => Math.max(max, n), 0);
        return `<tr>${row.map((cell, j) => {
            const highlight = highest > 0 && z[i][j - 1] === highest;
            return j === 0 ? `<th scope="row">${escapeHtml(cell)}</th>`
                : `<td${highlight ? ' class="row-maximum"' : ''}>${escapeHtml(cell)}</td>`;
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

function plotHeatmap({ rowKeys, colKeys, rowVar, colVar }, { z, label }, mode) {
    const trace = contingencyHeatmap(z, rowKeys, colKeys, modeLabels[mode], mode !== 'count');
    const layout = getAcademicLayout({
        title: { text: `${rowVar} × ${colVar} (${label})`, font: { size: 14 } },
        xaxis: { title: colVar, type: 'category' },
        yaxis: { title: rowVar, type: 'category', autorange: 'reversed' },
        margin: { l: 66, b: 68, r: 36, t: 50 }
    });
    Plotly.newPlot('crosstab-heatmap', [trace], layout, createPlotlyConfig('クロス集計', [rowVar, colVar, label]));
}
function runCrossTabulation(currentData) {
    const rowVar = document.getElementById('crosstab-row-var').value;
    const colVar = document.getElementById('crosstab-col-var').value;

    if (!rowVar || !colVar) { alert('行変数と列変数を選択してください'); return; }
    if (rowVar === colVar) { alert('異なる変数を選択してください'); return; }

    const table = buildContingencyTable(currentData, rowVar, colVar);
    if (table.total === 0 || table.rowKeys.length === 0 || table.colKeys.length === 0) {
        alert('2変数の両方に値がある行がありません。欠損値を確認してください。');
        return;
    }
    const tableData = { ...table, rowVar, colVar };

    const container = document.getElementById('crosstab-results');

    let currentMode = 'count';

    const renderAll = () => {
        const display = crossDisplay(tableData, currentMode);
        container.innerHTML = `
            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                <h4 style="color: #1e90ff; margin-bottom: 1rem; font-weight: bold;">
                    <i class="fas fa-th"></i> クロス集計表: ${escapeHtml(rowVar)} × ${escapeHtml(colVar)}
                </h4>

                <div style="margin-bottom: 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
                    <button id="crosstab-mode-count" class="btn ${currentMode === 'count' ? 'btn-primary' : 'btn-outline'}" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">度数</button>
                    <button id="crosstab-mode-row-pct" class="btn ${currentMode === 'row-pct' ? 'btn-primary' : 'btn-outline'}" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">行%</button>
                    <button id="crosstab-mode-col-pct" class="btn ${currentMode === 'col-pct' ? 'btn-primary' : 'btn-outline'}" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">列%</button>
                    <button id="crosstab-mode-total-pct" class="btn ${currentMode === 'total-pct' ? 'btn-primary' : 'btn-outline'}" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">全体%</button>
                    <button id="crosstab-download-btn" class="btn btn-outline" style="padding: 0.4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 0.85rem; margin-left: auto;">
                        <i class="fas fa-download"></i> CSV
                    </button>
                </div>

                <div id="crosstab-table-container">
                    ${renderTable(display)}
                </div>

                <p style="color: #6b7280; margin-top: 0.5rem; font-size: 0.85rem;">
                    <em>N</em>=${table.total}　行: ${table.rowKeys.length}カテゴリ　列: ${table.colKeys.length}カテゴリ
                    ${table.excludedRows > 0 ? `　欠損により除外: ${table.excludedRows}行` : ''}
                </p>

                <div id="crosstab-heatmap" style="margin-top: 1.5rem;"></div>
            </div>
        `;

        // Mode buttons
        const modes = ['count', 'row-pct', 'col-pct', 'total-pct'];
        modes.forEach(m => {
            document.getElementById(`crosstab-mode-${m}`).addEventListener('click', () => {
                currentMode = m;
                renderAll();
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

export function render(container, currentData, characteristics) {
    const { categoricalColumns } = characteristics;

    container.innerHTML = `
        <div class="crosstab-container">
            <div style="background: #1e90ff; color: white; padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                <h3 style="margin: 0; font-size: 1.5rem; font-weight: bold;">
                    <i class="fas fa-th"></i> クロス集計
                </h3>
                <p style="margin: 0.5rem 0 0 0; opacity: 0.9;">2つのカテゴリ変数の度数分布を集計し、関連を視覚的に確認します</p>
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
                        <li><strong>全体%:</strong> 全データに対する割合（全体=100%）</li>
                    </ul>
                </div>
            </div>

            <!-- データ概要 -->
            <div id="crosstab-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <!-- 設定 -->
            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                <div id="crosstab-row-container" style="margin-bottom: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
                <div id="crosstab-col-container" style="margin-bottom: 1.5rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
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

    createAnalysisButton('crosstab-run-container', '集計を実行', () => runCrossTabulation(currentData), { id: 'run-crosstab-btn' });
}
