// ==========================================
// UI Helpers
// ==========================================
import { MultiSelect } from './components/MultiSelect.js';
import { getSignificanceSymbol } from './analyses/constants.js';
import { performHolmCorrection } from './utils/stat_distributions.js';
import { comparisonBrackets, comparisonSpace } from './utils/comparison_brackets.js';
import { bilingualHtml, getLocale, getSourceText, translateText } from './i18n.js';

export { bilingualHtml, getSignificanceSymbol };

/**
 * Toggles the visibility of a collapsible section.
 * @param {HTMLElement} header - The header element of the collapsible section.
 */
export function toggleCollapsible(header) {
    header.classList.toggle('collapsed');
    const content = header.nextElementSibling;
    content.classList.toggle('collapsed');
    content.inert = header.classList.contains('collapsed');
    header.setAttribute('aria-expanded', String(!content.inert));
}

let collapsibleIndex = 0;
export function configureCollapsibleHeader(header) {
    const content = header.nextElementSibling;
    if (!content || header.dataset.collapsibleReady) return;
    header.dataset.collapsibleReady = 'true';
    header.setAttribute('role', 'button');
    header.tabIndex = 0;
    if (!content.id) content.id = 'preview-content-' + ++collapsibleIndex;
    header.setAttribute('aria-controls', content.id);
    content.inert = header.classList.contains('collapsed');
    header.setAttribute('aria-expanded', String(!content.inert));
    header.addEventListener('click', () => toggleCollapsible(header));
    header.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            header.click();
        }
    });
}

/**
 * Displays a loading message in the upload area.
 * @param {string} message - The message to display.
 */
export function showLoadingMessage(message) {
    const uploadText = document.querySelector('.upload-text');
    if (uploadText) {
        uploadText.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${message}`;
    }
}

/**
 * Hides the loading message in the upload area.
 */
export function hideLoadingMessage() {
    const uploadText = document.querySelector('.upload-text');
    if (uploadText) {
        uploadText.textContent = 'ここにファイルをドラッグ＆ドロップ';
    }
}

/**
 * Shows an error message using a simple alert.
 * @param {string} message - The error message to show.
 */
export function showError(message) {
    alert(`エラー: ${message}`);
    hideLoadingMessage();
}

/**
 * 空欄として扱うセルかを判定する。0 や false は有効値として保持する。
 * @param {*} value - セル値
 * @returns {boolean}
 */
export function isMissingCell(value) {
    return value == null || (typeof value === 'string' && value.trim() === '');
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * セルの値を数値に変換する。欠損（null・空文字）は 0 ではなく NaN にする。
 * （Number(null) が 0 になり、欠損が0点として計算されるのを防ぐ）
 */
export function toNumericCell(value) {
    return isMissingCell(value) ? NaN : Number(value);
}

function compareCategoryValues(a, b) {
    return String(a).localeCompare(String(b), 'ja', {
        numeric: true,
        sensitivity: 'base'
    });
}

/**
 * 2つのカテゴリ変数から、リストワイズ除外済みの分割表を作成する。
 * @param {Array<Object>} data - 行データ
 * @param {string} rowVar - 行変数
 * @param {string} colVar - 列変数
 * @returns {object}
 */
export function buildContingencyTable(data, rowVar, colVar) {
    const sourceRows = Array.isArray(data) ? data : [];
    const validRows = sourceRows.filter(row => (
        row
        && !isMissingCell(row[rowVar])
        && !isMissingCell(row[colVar])
    ));
    const rowKeys = [...new Set(validRows.map(row => row[rowVar]))].sort(compareCategoryValues);
    const colKeys = [...new Set(validRows.map(row => row[colVar]))].sort(compareCategoryValues);
    const rowIndex = new Map(rowKeys.map((value, index) => [value, index]));
    const colIndex = new Map(colKeys.map((value, index) => [value, index]));
    const observed = Array.from({ length: rowKeys.length }, () => new Array(colKeys.length).fill(0));

    validRows.forEach(row => {
        observed[rowIndex.get(row[rowVar])][colIndex.get(row[colVar])]++;
    });

    const rowTotals = observed.map(row => row.reduce((sum, value) => sum + value, 0));
    const colTotals = colKeys.map((_, col) => (
        observed.reduce((sum, row) => sum + row[col], 0)
    ));
    const total = validRows.length;
    const expected = rowKeys.map((_, row) => (
        colKeys.map((__, col) => (
            total > 0 ? (rowTotals[row] * colTotals[col]) / total : 0
        ))
    ));

    return {
        rowKeys,
        colKeys,
        observed,
        rowTotals,
        colTotals,
        expected,
        total,
        validRows,
        excludedRows: sourceRows.length - validRows.length
    };
}

/**
 * 調整済み標準化残差からセルごとの両側p値を求める。
 * 2×2表は独立な対比が1つなので補正せず、R×C表は全セルを1族としてHolm補正する。
 * @param {number[][]} residuals - 調整済み標準化残差
 * @returns {Array<Array<{raw: number, adjusted: number, method: string}>>}
 */
export function calculateResidualPValues(residuals) {
    const rowCount = residuals.length;
    const colCount = residuals[0]?.length || 0;
    const cells = residuals.flatMap((row, rowIndex) => (
        row.map((z, colIndex) => {
            const raw = Number.isFinite(z)
                ? Math.min(1, Math.max(0, 2 * (1 - jStat.normal.cdf(Math.abs(z), 0, 1))))
                : NaN;
            return { rowIndex, colIndex, p: raw };
        })
    ));
    const is2x2 = rowCount === 2 && colCount === 2;
    const adjustedCells = is2x2
        ? cells.map(cell => ({ ...cell, p_holm: cell.p }))
        : performHolmCorrection(cells);
    const result = Array.from({ length: rowCount }, () => new Array(colCount));

    adjustedCells.forEach(cell => {
        result[cell.rowIndex][cell.colIndex] = {
            raw: cell.p,
            adjusted: cell.p_holm,
            method: is2x2 ? 'none-2x2' : 'holm'
        };
    });
    return result;
}

/**
 * p値を画面・報告表で共通利用できる形式へ整形する。
 * @param {number} p - p値
 * @param {object} options - 表示オプション
 * @returns {string}
 */
export function formatPValue(p, options = {}) {
    const { digits = 3, includeP = true, html = false } = options;
    const value = Number(p);
    const prefix = includeP ? (html ? '<em>p</em> ' : 'p ') : '';
    if (!Number.isFinite(value) || value < 0 || value > 1) return `${prefix}= -`;
    if (value < 0.001) return `${prefix}${html ? '&lt;' : '<'} .001`;
    return `${prefix}= ${value.toFixed(digits)}`;
}

let mathJaxPromise = null;

/**
 * TeX区切りを含む要素だけMathJaxで整形する。
 * 読み込みに失敗した場合は元の式を残し、分析画面の表示を継続する。
 * @param {HTMLElement} root - 数式を含む可能性があるルート要素
 * @returns {Promise<boolean>}
 */
export async function typesetMathIn(root) {
    if (!root || !/\\[\(\[]/.test(root.textContent || '')) return false;

    if (!mathJaxPromise) {
        if (window.MathJax?.typesetPromise) {
            mathJaxPromise = Promise.resolve(window.MathJax);
        } else {
            window.MathJax = {
                tex: {
                    inlineMath: [['\\(', '\\)']],
                    displayMath: [['\\[', '\\]']]
                },
                startup: { typeset: false }
            };
            mathJaxPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js';
                script.async = true;
                script.onload = () => resolve(window.MathJax);
                script.onerror = () => reject(new Error('MathJaxを読み込めませんでした。'));
                document.head.appendChild(script);
            }).catch(error => {
                console.warn(error.message);
                mathJaxPromise = null;
                return null;
            });
        }
    }

    const mathJax = await mathJaxPromise;
    if (!mathJax?.typesetPromise || !root.isConnected) return false;
    try {
        await mathJax.typesetPromise([root]);
        return true;
    } catch (error) {
        console.warn('数式を整形できませんでした。', error);
        return false;
    }
}

/**
 * Creates and returns an HTML table from data.
 * @param {string[]} headers - The table headers.
 * @param {string[]} rowLabels - The labels for each row.
 * @param {Array<Array<number|string>>} data - The 2D array of table data.
 * @returns {string} The generated HTML table string.
 */
export function toHtmlTable(headers, rowLabels, data) {
    let table = '<table class="table"><thead><tr><th></th>';
    headers.forEach(h => table += `<th>${h}</th>`);
    table += '</tr></thead><tbody>';
    rowLabels.forEach((r, i) => {
        table += `<tr><th>${r}</th>`;
        data[i].forEach(d => table += `<td>${d.toFixed ? d.toFixed(2) : d}</td>`);
        table += '</tr>';
    });
    table += '</tbody></table>';
    return table;
};

/**
 * Gets the interpretation of Cohen's d effect size.
 * @param {number} d - Cohen's d value.
 * @returns {string} The interpretation text.
 */
export function getEffectSizeInterpretation(d) {
    if (!Number.isFinite(d)) return '効果量を計算できません';
    const absD = Math.abs(d);
    if (absD >= 0.8) return `大きい効果 (|d| = ${absD.toFixed(3)})`;
    if (absD >= 0.5) return `中程度の効果 (|d| = ${absD.toFixed(3)})`;
    if (absD >= 0.2) return `小さい効果 (|d| = ${absD.toFixed(3)})`;
    return `効果はほとんどない (|d| = ${absD.toFixed(3)})`;
};

/**
 * Performs Levene's Test for Homogeneity of Variance (k groups).
 * Supports both (group1, group2) arguments or ([group1, group2, ...]) argument.
 * @param {Array<number[]>|number[]} groups - Array of arrays, where each inner array is data for a group.
 * @returns {object} { F, p, significant }
 */
export function calculateLeveneTest(groups) {
    // Brown-Forsythe variant: deviations are computed from jStat.median below.
    let groupArrays = [];
    if (arguments.length > 1) {
        groupArrays = Array.from(arguments);
    } else if (Array.isArray(groups) && Array.isArray(groups[0])) {
        groupArrays = groups;
    } else {
        return { F: 0, p: 1, significant: false };
    }

    groupArrays = groupArrays
        .map(g => Array.isArray(g) ? g.filter(v => v != null && Number.isFinite(Number(v))).map(Number) : [])
        .filter(g => g.length > 0);

    if (groupArrays.length < 2 || groupArrays.some(g => g.length < 2)) {
        return { F: NaN, p: NaN, significant: false };
    }

    // 1. Calculate medians (Brown-Forsythe variant: more robust to non-normality)
    const groupMedians = groupArrays.map(g => jStat.median(g));

    // 2. Calculate absolute deviations from group medians
    const deviations = groupArrays.map((g, i) => g.map(v => Math.abs(v - groupMedians[i])));

    // 3. Perform One-Way ANOVA on deviations
    const allDevs = deviations.flat();
    const grandMeanDev = jStat.mean(allDevs);
    const N = allDevs.length;
    const k = groupArrays.length;
    if (N <= k) {
        return { F: NaN, p: NaN, significant: false };
    }

    // Sum of Squares Between
    let SSb = 0;
    deviations.forEach((gDevs, i) => {
        const meanDev = jStat.mean(gDevs);
        SSb += gDevs.length * Math.pow(meanDev - grandMeanDev, 2);
    });
    const dfb = k - 1;
    const MSb = SSb / dfb;

    // Sum of Squares Within
    let SSw = 0;
    deviations.forEach((gDevs, i) => {
        const meanDev = jStat.mean(gDevs);
        SSw += jStat.sum(gDevs.map(d => Math.pow(d - meanDev, 2)));
    });
    const dfw = N - k;
    if (dfw <= 0 || dfb <= 0) {
        return { F: NaN, p: NaN, significant: false };
    }
    const MSw = SSw / dfw;
    if (MSw === 0) {
        // MSw=0 means all within-group deviations are identical
        // If MSb is also 0, groups have equal variance → not significant
        if (MSb === 0) {
            return { F: 0, p: 1, significant: false };
        }
        return { F: Infinity, p: 0, significant: true };
    }

    const F = MSb / MSw;
    const p = 1 - jStat.centralF.cdf(F, dfb, dfw);
    if (!Number.isFinite(F) || !Number.isFinite(p)) {
        return { F: NaN, p: NaN, significant: false };
    }

    return { F, p, significant: p < 0.05 };
}

// ==========================================
// Data Preview and Summary Statistics
// ==========================================

/**
 * Renders a sortable data preview table with all rows displayed.
 * @param {string} containerId - The ID of the container element.
 * @param {Array<Object>} data - The data array to display.
 * @param {string} title - The title for the data preview section.
 * @returns {Object} An object with methods to control the data preview.
 */
export function renderDataPreview(containerId, data, title = 'データプレビュー') {
    const container = document.getElementById(containerId);
    if (!container) {
        console.error(`Container with ID "${containerId}" not found`);
        return null;
    }

    if (!data || data.length === 0) {
        container.innerHTML = '<p>表示するデータがありません。</p>';
        return null;
    }

    const pageSize = 100;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    let currentData = [...data];
    let offset = 0;

    function renderTable() {
        const columns = Object.keys(currentData[0] || {});
        const count = currentData.length;
        container.innerHTML = `
            <div class="preview-heading">
                <h5>${escapeHtml(title)} (${count}行 × ${columns.length}列)</h5>
                ${count > pageSize ? `<div class="preview-pages">
                    <button type="button" aria-label="前のページ" title="前のページ"><i class="fas fa-chevron-left"></i></button>
                    <span role="status"></span>
                    <button type="button" aria-label="次のページ" title="次のページ"><i class="fas fa-chevron-right"></i></button>
                </div>` : ''}
            </div>
            <div class="table-container" style="overflow: auto; max-height: min(600px, 70vh);">
                <table class="table" data-i18n-ignore>
                    <thead><tr style="position: sticky; top: 0; background: #f1f5f9; z-index: 10;">
                        ${columns.map(col => `<th scope="col" data-column="${escapeHtml(col)}"><button type="button" class="preview-sort">${escapeHtml(col)} <i class="fas fa-sort"></i></button></th>`).join('')}
                    </tr></thead>
                    <tbody></tbody>
                </table>
            </div>`;
        const viewport = container.querySelector('.table-container');
        const tbody = viewport.querySelector('tbody');
        const [prev, next] = container.querySelectorAll('.preview-pages button');
        const range = container.querySelector('.preview-pages span');

        function showPage(start) {
            offset = start;
            const end = Math.min(start + pageSize, count);
            tbody.innerHTML = currentData.slice(start, end).map(row =>
                '<tr>' + columns.map(col => `<td>${escapeHtml(row[col])}</td>`).join('') + '</tr>'
            ).join('');
            viewport.scrollTop = 0;
            if (range) {
                range.textContent = `${start + 1}–${end} / ${count}`;
                prev.disabled = !start;
                next.disabled = end >= count;
            }
        }
        prev?.addEventListener('click', () => showPage(offset - pageSize));
        next?.addEventListener('click', () => showPage(offset + pageSize));

        // 表示するページだけを描画する。並べ替えは分析用データと独立した全行に適用する。
        viewport.querySelectorAll('th[data-column]').forEach(th => {
            th.addEventListener('click', () => {
                const column = th.dataset.column;
                const direction = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
                const active = viewport.querySelector('[aria-sort]');
                active?.removeAttribute('aria-sort');
                if (active) active.querySelector('i').className = 'fas fa-sort';
                th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
                th.querySelector('i').className = direction === 1 ? 'fas fa-sort-up' : 'fas fa-sort-down';
                currentData.sort((a, b) => {
                    const x = a[column], y = b[column];
                    if (x == null || y == null) return Number(x == null) - Number(y == null);
                    return direction * (typeof x === 'number' && typeof y === 'number'
                        ? x - y : collator.compare(x, y));
                });
                showPage(0);
            });
        });
        showPage(offset);
    }

    renderTable();
    return {
        updateData: newData => {
            currentData = [...newData];
            offset = 0;
            renderTable();
        },
        refresh: renderTable
    };
}

/**
 * Renders summary statistics for the given data.
 * @param {string} containerId - The ID of the container element.
 * @param {Array<Object>} data - The data array to analyze.
 * @param {Object} characteristics - The data characteristics object with numericColumns, categoricalColumns, textColumns.
 * @param {string} title - The title for the summary statistics section.
 */
export function renderSummaryStatistics(containerId, data, characteristics, title = '要約統計量') {
    const container = document.getElementById(containerId);
    if (!container) {
        console.error(`Container with ID "${containerId}" not found`);
        return;
    }

    if (!data || data.length === 0) {
        container.innerHTML = '<p>統計量を計算するデータがありません。</p>';
        return;
    }

    const { numericColumns, categoricalColumns, textColumns } = characteristics;
    const allColumns = Object.keys(data[0]);

    const incomplete = data.reduce((count, row) =>
        count + Number(allColumns.some(col => row[col] == null)), 0);
    const missingSummary = bilingualHtml(
        `欠損のある行　${incomplete} / ${data.length}行`,
        `Rows with missing values　${incomplete} / ${data.length}`
    );
    const home = containerId === 'summary-stats-container';
    const headings = [
        ['変数名', 'Variable'], ['型', 'Type'], ['欠損値(%)', 'Missing (%)'],
        ['平均', 'Mean'], ['標準偏差', 'SD'], ['最小値', 'Minimum'],
        ['中央値', 'Median'], ['最大値', 'Maximum'],
        ...(home ? [['有効数', 'Valid N']] : []), ['ユニーク数', 'Unique']
    ];
    let tableHtml = `
        ${home ? '' : `<h5>${escapeHtml(title)}</h5>`}
        <div class="summary-coverage">
            <strong>${missingSummary}</strong>
            ${incomplete ? bilingualHtml('平均や中央値は、列ごとに欠損値を除いて計算します。',
                'Means and medians exclude missing values separately for each column.') : ''}
        </div>
        <div class="table-container" tabindex="0" role="region" aria-label="${escapeHtml(title)}" style="overflow-x: auto; max-height: min(600px, 70vh); overflow-y: auto;">
        <table class="table summary-table">
            <thead>
                <tr style="position: sticky; top: 0; background: #f1f5f9; z-index: 10;">
                    ${headings.map(([ja,en]) => `<th scope="col">${home ? bilingualHtml(ja,en) : ja}</th>`).join('')}
                </tr>
            </thead>
            <tbody>
    `;

    allColumns.forEach(col => {
        const values = data.map(row => row[col]).filter(v => v != null);
        const missingRate = (((data.length - values.length) / data.length) * 100).toFixed(1);

        let type = '不明';
        let stats = { mean: '-', std: '-', min: '-', median: '-', max: '-', unique: '-' };

        if (numericColumns.includes(col)) {
            type = '数値';
            if (values.length > 0) {
                const jstat = jStat(values);
                stats.mean = jstat.mean().toFixed(3);
                if (values.length > 1) stats.std = jstat.stdev(true).toFixed(3);
                stats.min = jstat.min().toFixed(3);
                stats.median = jstat.median().toFixed(3);
                stats.max = jstat.max().toFixed(3);
            }
            stats.unique = new Set(values).size;
        } else {
            if (categoricalColumns.includes(col)) type = 'カテゴリ';
            else if (textColumns.includes(col)) type = 'テキスト';
            stats.unique = new Set(values).size;
        }

        // Keep one table for all widths. The compact layout pairs each
        // value with the same heading without changing text copied from it.
        const cells = [missingRate + '%', stats.mean, stats.std, stats.min, stats.median,
            stats.max, ...(home ? [values.length] : []), stats.unique];
        tableHtml += `
            <tr>
                <td data-i18n-ignore><strong>${escapeHtml(col)}</strong></td>
                <td>${type}</td>
                ${cells.map((value,i) => {
                    const [ja,en] = headings[i+2];
                    const label = home ? ` data-ja="${ja}" data-en="${en}"` : '';
                    const style = i === 0 && values.length < data.length ? ' class="has-missing"'
                        : home && i === 6 ? ' class="summary-valid"' : '';
                    return `<td${label}${style}>${value}</td>`;
                }).join('')}
            </tr>
        `;
    });

    tableHtml += `
            </tbody>
        </table>
        </div>
    `;

    container.innerHTML = tableHtml;
}

/**
 * Renders a collapsible data overview section with data preview and summary statistics (like the top page).
 * @param {string} containerSelector - The CSS selector for the container element.
 * @param {Array<Object>} data - The data array to display.
 * @param {Object} characteristics - The data characteristics object.
 * @param {Object} options - Options for customization.
 * @param {boolean} options.initiallyCollapsed - Whether sections should start collapsed (default: true).
 */
export function renderDataOverview(containerSelector, data, characteristics, options = {}) {
    const { initiallyCollapsed = true } = options;
    const container = document.querySelector(containerSelector);

    if (!container) {
        console.error(`Container with selector "${containerSelector}" not found`);
        return;
    }

    const collapsedClass = initiallyCollapsed ? 'collapsed' : '';

    // 折りたたみ可能なセクションのHTML構造を作成
    container.innerHTML = `
        <div class="collapsible-section">
            <div class="collapsible-header ${collapsedClass}">
                <h3><i class="fas fa-table"></i> データプレビュー</h3>
                <i class="fas fa-chevron-down toggle-icon"></i>
            </div>
            <div class="collapsible-content ${collapsedClass}">
                <div id="${containerSelector.replace(/[^a-zA-Z0-9]/g, '_')}_dataframe" class="table-container"></div>
            </div>
        </div>

        <div class="collapsible-section">
            <div class="collapsible-header ${collapsedClass}">
                <h3><i class="fas fa-chart-bar"></i> 要約統計量</h3>
                <i class="fas fa-chevron-down toggle-icon"></i>
            </div>
            <div class="collapsible-content ${collapsedClass}">
                <div id="${containerSelector.replace(/[^a-zA-Z0-9]/g, '_')}_summary" class="table-container"></div>
            </div>
        </div>
    `;

    // データプレビューと要約統計量をレンダリング
    const dataframeId = `${containerSelector.replace(/[^a-zA-Z0-9]/g, '_')}_dataframe`;
    const summaryId = `${containerSelector.replace(/[^a-zA-Z0-9]/g, '_')}_summary`;

    renderDataPreview(dataframeId, data, 'データプレビュー');
    renderSummaryStatistics(summaryId, data, characteristics, '要約統計量');

    // 折りたたみイベントリスナーを追加
    container.querySelectorAll('.collapsible-header').forEach(configureCollapsibleHeader);
}
// ==========================================
// UI Generators
// ==========================================

/**
 * Creates a standard variable selector (select element).
 * Supports single and multiple selection (with click-to-toggle for multiple).
 * @param {HTMLElement|string} container - The container element or ID.
 * @param {string[]} columns - The list of column names to display as options.
 * @param {string} id - The ID for the select element.
 * @param {Object} options - Configuration options.
 * @param {boolean} options.multiple - Whether to allow multiple selection.
 * @param {string} options.label - Optional label text to display before the select.
 * @param {string} options.placeholder - Placeholder text for the first option (for single select).
 * @param {boolean} options.disabled - Whether the select should be disabled initially.
 * @returns {HTMLSelectElement} The created select element.
 */
export function createVariableSelector(container, columns, id, options = {}) {
    const {
        multiple = false,
        label = null,
        placeholder = '選択してください...',
        disabled = false
    } = options;

    const targetContainer = typeof container === 'string' ? document.getElementById(container) : container;

    // Clear container content explicitly if needed, but usually we append or overwrite.
    if (targetContainer) {
        targetContainer.innerHTML = '';

        if (label) {
            const labelEl = document.createElement('label');
            labelEl.style.fontWeight = 'bold';
            labelEl.style.color = '#2d3748';
            labelEl.style.display = 'block';
            labelEl.style.marginBottom = '0.5rem';
            labelEl.innerHTML = label;
            targetContainer.appendChild(labelEl);
        }
    }

    // If it's a multi-select, use the custom component
    if (multiple) {
        return createCustomMultiSelect(targetContainer, columns, id, placeholder, disabled);
    }

    const select = document.createElement('select');
    select.id = id;
    select.style.width = '100%';
    select.style.padding = '0.75rem';
    select.style.border = '2px solid #cbd5e0';
    select.style.borderRadius = '8px';
    select.style.fontSize = '1rem';

    // 列名に引用符や < が含まれても壊れないよう、option は DOM で作る
    const addOption = (value, text) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        select.appendChild(option);
    };
    if (disabled || !columns || columns.length === 0) {
        select.disabled = true;
        addOption('', placeholder);
    } else {
        if (!multiple) addOption('', placeholder);
        columns.forEach(col => addOption(col, col));
    }

    if (targetContainer) {
        targetContainer.appendChild(select);
    }
    return select;
}

/**
 * Helper to create a custom multi-select component.
 */
function createCustomMultiSelect(container, options, id, placeholder, disabled) {
    // Hidden native select for compatibility (value holding)
    const hiddenSelect = document.createElement('select');
    hiddenSelect.id = id;
    hiddenSelect.multiple = true;
    hiddenSelect.style.display = 'none'; // Hide it

    // Add options to hidden select
    options.forEach(opt => {
        const option = document.createElement('option');
        option.value = opt;
        option.text = opt;
        hiddenSelect.appendChild(option);
    });
    container.appendChild(hiddenSelect);

    if (disabled || !options || options.length === 0) {
        const msg = document.createElement('div');
        msg.className = 'multiselect-input disabled';
        msg.style.background = '#f1f5f9';
        msg.style.cursor = 'not-allowed';
        msg.innerHTML = '<span class="multiselect-placeholder">選択可能な項目がありません</span>';
        container.appendChild(msg);
        return hiddenSelect;
    }

    const msContainer = document.createElement('div');
    container.appendChild(msContainer);

    // Instantiate MultiSelect with compatibility wrapper
    const ms = new MultiSelect(msContainer, options, {
        placeholder: placeholder,
        defaultSelected: [],
        onChange: (selectedValues) => {
            Array.from(hiddenSelect.options).forEach(opt => {
                opt.selected = selectedValues.includes(opt.value);
            });
            hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
    });
    hiddenSelect.multiSelectInstance = ms;

    return hiddenSelect;
}

/**
 * createVariableSelector で作った選択欄に、プログラムから値を設定する。
 * 単一選択・複数選択のどちらにも対応し、change イベントを発火させる。
 * @param {HTMLSelectElement|string} selectOrId - select 要素またはその ID
 * @param {string|string[]} values - 設定する値
 * @returns {boolean} 設定できた場合 true
 */
export function setVariableSelectorValue(selectOrId, values) {
    const select = typeof selectOrId === 'string' ? document.getElementById(selectOrId) : selectOrId;
    if (!select) return false;
    const list = (Array.isArray(values) ? values : [values]).map(String);

    if (select.multiple) {
        if (select.multiSelectInstance) {
            select.multiSelectInstance.setValue(list);
        } else {
            Array.from(select.options).forEach(option => {
                option.selected = list.includes(option.value);
            });
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        // 分析モジュールは selectedOptions の順に変数を読むため、指定した順に option を並べ替える
        [...list].reverse().forEach(value => {
            const option = Array.from(select.options).find(item => item.value === value);
            if (option) select.insertBefore(option, select.firstChild);
        });
        return list.every(value => Array.from(select.selectedOptions).some(option => option.value === value));
    }

    const value = list[0] ?? '';
    if (!Array.from(select.options).some(option => option.value === value)) return false;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
}

/**
 * Creates a specialized single-select component for pair selection (Pre/Post).
 * Matches the DOM structure expected by the pairs test.
 * @param {string} containerId - Container ID to append to.
 * @param {Array<string>} options - List of variable names.
 * @param {string} id - ID for the hidden select element.
 * @param {string} placeholder - Placeholder text.
 */
export function createPairSelector(containerId, options, id, placeholder) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';

    // Hidden select for value holding
    const hiddenSelect = document.createElement('select');
    hiddenSelect.id = id;
    hiddenSelect.style.display = 'none';
    options.forEach(opt => {
        const o = document.createElement('option');
        o.value = opt;
        o.text = opt;
        hiddenSelect.appendChild(o);
    });
    container.appendChild(hiddenSelect);

    if (!options || options.length === 0) {
        const msg = document.createElement('div');
        msg.className = 'pairs-select-input disabled';
        msg.textContent = '変数なし';
        container.appendChild(msg);
        return;
    }

    // Custom UI Wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'pairs-select-wrapper';
    wrapper.style.position = 'relative';

    // Input Area
    const inputArea = document.createElement('div');
    inputArea.className = 'pairs-select-input';
    inputArea.style.border = '1px solid #e2e8f0';
    inputArea.style.padding = '0.5rem';
    inputArea.style.borderRadius = '6px';
    inputArea.style.cursor = 'pointer';
    inputArea.style.background = 'white';
    inputArea.style.display = 'flex';
    inputArea.style.justifyContent = 'space-between';
    inputArea.style.alignItems = 'center';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'pairs-current-value';
    labelSpan.textContent = placeholder;
    labelSpan.style.color = '#64748b';
    inputArea.appendChild(labelSpan);

    const arrow = document.createElement('i');
    arrow.className = 'fas fa-chevron-down';
    arrow.style.color = '#cbd5e1';
    inputArea.appendChild(arrow);

    // Dropdown
    const dropdown = document.createElement('div');
    dropdown.className = 'pairs-select-dropdown';
    dropdown.style.position = 'absolute';
    dropdown.style.top = '100%';
    dropdown.style.left = '0';
    dropdown.style.right = '0';
    dropdown.style.background = 'white';
    dropdown.style.border = '1px solid #e2e8f0';
    dropdown.style.borderRadius = '6px';
    dropdown.style.zIndex = '100';
    dropdown.style.marginTop = '4px';
    dropdown.style.maxHeight = '200px';
    dropdown.style.overflowY = 'auto';
    dropdown.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)';
    dropdown.style.display = 'none';

    options.forEach(opt => {
        const item = document.createElement('div');
        item.className = 'pairs-select-option';
        item.style.padding = '0.5rem';
        item.style.cursor = 'pointer';
        item.textContent = opt;
        item.dataset.value = opt;

        item.addEventListener('mouseenter', () => item.style.background = '#f1f5f9');
        item.addEventListener('mouseleave', () => item.style.background = 'white');

        item.addEventListener('click', (e) => {
            e.stopPropagation();
            // Update hidden select
            hiddenSelect.value = opt;
            hiddenSelect.dispatchEvent(new Event('change')); // Trigger change listener

            // Update UI
            labelSpan.textContent = opt;
            labelSpan.style.color = '#334155';
            dropdown.style.display = 'none';
        });

        dropdown.appendChild(item);
    });

    // Toggle Dropdown
    inputArea.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dropdown.style.display === 'block';
        // Close others
        document.querySelectorAll('.pairs-select-dropdown').forEach(d => d.style.display = 'none');
        dropdown.style.display = isOpen ? 'none' : 'block';
    });

    // Close on click outside
    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target)) {
            dropdown.style.display = 'none';
        }
    });

    wrapper.appendChild(inputArea);
    wrapper.appendChild(dropdown);
    container.appendChild(wrapper);

    return hiddenSelect;
}

/**
 * Creates a specialized multi-pair selector component.
 * Allows adding/removing rows of Pre/Post variable pairs.
 * @param {string} containerId - Container ID to append to.
 * @param {Array<string>} options - List of variable names.
 */
export function createMultiPairSelector(containerId, options) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';

    // Header
    const header = document.createElement('div');
    header.style.display = 'grid';
    header.style.gridTemplateColumns = '1fr 1fr 40px';
    header.style.gap = '0.5rem';
    header.style.marginBottom = '0.5rem';
    header.style.fontWeight = 'bold';
    header.style.color = '#4b5563';
    header.style.fontSize = '0.9rem';
    header.innerHTML = `
        <div>Pre (Time 1)</div>
        <div>Post (Time 2)</div>
        <div></div>
    `;
    container.appendChild(header);

    // List Container
    const listContainer = document.createElement('div');
    listContainer.id = `${containerId}-list`;
    listContainer.style.marginBottom = '0.5rem';
    container.appendChild(listContainer);

    // Add Button
    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-secondary';
    addBtn.style.fontSize = '0.85rem';
    addBtn.style.padding = '0.25rem 0.75rem';
    addBtn.innerHTML = '<i class="fas fa-plus"></i> ペアを追加';
    addBtn.onclick = () => addPairRow(listContainer, options);
    container.appendChild(addBtn);

    // Helper to add a row
    function addPairRow(parent, opts) {
        const row = document.createElement('div');
        row.className = 'pair-row';
        row.style.display = 'grid';
        row.style.gridTemplateColumns = '1fr 1fr 40px';
        row.style.gap = '0.5rem';
        row.style.marginBottom = '0.5rem';

        const createSelect = (cls) => {
            const sel = document.createElement('select');
            sel.className = `form-select ${cls}`;
            sel.style.width = '100%';
            sel.style.fontSize = '0.9rem';
            sel.style.padding = '0.4rem';

            let html = '<option value="">選択...</option>';
            opts.forEach(o => html += `<option value="${o}">${o}</option>`);
            sel.innerHTML = html;
            return sel;
        };

        const preSelect = createSelect('pre-select');
        const postSelect = createSelect('post-select');

        const removeBtn = document.createElement('button');
        removeBtn.className = 'btn-icon';
        removeBtn.innerHTML = '<i class="fas fa-trash-alt"></i>';
        removeBtn.style.color = '#ef4444';
        removeBtn.style.border = 'none';
        removeBtn.style.background = 'none';
        removeBtn.style.cursor = 'pointer';
        removeBtn.title = '削除';
        removeBtn.setAttribute('aria-label', 'ペア行を削除');
        removeBtn.onclick = () => row.remove();

        row.appendChild(preSelect);
        row.appendChild(postSelect);
        row.appendChild(removeBtn);
        parent.appendChild(row);
    }

    // Add initial empty row
    addPairRow(listContainer, options);
}

/**
 * Creates a selector for multiple sets of variables (for One-Way Repeated ANOVA).
 * Each set can have multiple variables (min 3).
 * @param {string} containerId - Container ID.
 * @param {Array<string>} options - List of variable names.
 */
export function createMultiSetSelector(containerId, options) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';

    // List Container
    const listContainer = document.createElement('div');
    listContainer.id = `${containerId}-list`;
    listContainer.style.marginBottom = '1rem';
    container.appendChild(listContainer);

    // Add Set Button
    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-secondary';
    addBtn.style.fontSize = '0.9rem';
    addBtn.style.padding = '0.5rem 1rem';
    addBtn.innerHTML = '<i class="fas fa-plus-circle"></i> 分析セットを追加 (変数3つ以上)';
    addBtn.onclick = () => addSetRow(listContainer, options);
    container.appendChild(addBtn);

    // Helper to add a set row
    function addSetRow(parent, opts) {
        const row = document.createElement('div');
        row.className = 'set-row';
        row.style.background = '#f8fafc';
        row.style.border = '1px solid #e2e8f0';
        row.style.borderRadius = '8px';
        row.style.padding = '1rem';
        row.style.marginBottom = '1rem';
        row.style.position = 'relative';

        // Remove Button (Top Right)
        const removeBtn = document.createElement('button');
        removeBtn.className = 'btn-icon';
        removeBtn.innerHTML = '<i class="fas fa-times"></i>';
        removeBtn.style.position = 'absolute';
        removeBtn.style.top = '0.5rem';
        removeBtn.style.right = '0.5rem';
        removeBtn.style.color = '#94a3b8';
        removeBtn.style.border = 'none';
        removeBtn.style.background = 'none';
        removeBtn.style.cursor = 'pointer';
        removeBtn.title = '分析セットを削除';
        removeBtn.setAttribute('aria-label', '分析セットを削除');
        removeBtn.onclick = () => row.remove();
        row.appendChild(removeBtn);

        // Title
        const title = document.createElement('h5');
        title.style.margin = '0 0 0.5rem 0';
        title.style.fontSize = '0.95rem';
        title.style.color = '#475569';
        title.innerHTML = '<i class="fas fa-layer-group"></i> 分析セット';
        row.appendChild(title);

        // Variable Selector Area
        const varSelectorContainer = document.createElement('div');
        varSelectorContainer.className = 'multi-set-vars'; // Added class for querying
        // Use a unique ID for the internal selector
        const uniqueId = `set-selector-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        varSelectorContainer.id = uniqueId;
        row.appendChild(varSelectorContainer);

        // Append to parent first so it's in the DOM
        parent.appendChild(row);

        // Create the selector using the standard helper
        createVariableSelector(uniqueId, opts, uniqueId + '-select', {
            label: '変数を選択（3つ以上）:',
            multiple: true
        });
    }

    // Add initial empty set
    addSetRow(listContainer, options);
}

/**
 * サンプルサイズ情報（全体N、グループ別N）のHTMLを生成して表示する
 * @param {HTMLElement|string} container - 表示先のコンテナ要素またはID
 * @param {number} totalN - 全体サンプルサイズ
 * @param {Array} groups - グループ情報の配列 [{ label: "Group A", count: 10, color: "#11b981", icon: "fas fa-user-tag" }, ...]
 */
export function renderSampleSizeInfo(container, totalN, groups = []) {
    const target = typeof container === 'string' ? document.getElementById(container) : container;
    if (!target) return;

    // グループ別の人数（色やアイコンでは区別せず、ラベルと数値で示す）
    const groupCards = groups.map(g => `
            <div>
                <dt>${g.label}</dt>
                <dd>${g.count}</dd>
            </div>`).join('');

    const html = `
    <div class="sample-size-block">
        <h4><i class="fas fa-users" aria-hidden="true"></i> サンプルサイズ</h4>
        <dl class="sample-size-list">
            <div>
                <dt>全体</dt>
                <dd>N = ${totalN}</dd>
            </div>${groupCards}
        </dl>
    </div>
`;

    // 既存のコンテンツに追加するか、置き換えるか。
    // ここでは新しいdivを作成して追加する安全な方法をとる
    const wrapper = document.createElement('div');
    wrapper.innerHTML = html;
    target.appendChild(wrapper.firstElementChild);
}

/**
 * 分析実行ボタンを生成して表示する
 * @param {HTMLElement|string} container - 表示先のコンテナ要素またはID
 * @param {string} text - ボタンのテキスト
 * @param {Function} onClick - クリック時のコールバック関数
 * @param {Object} options - オプション { icon: "fas fa-play", id: "btn-id", color: "#1e90ff" }
 */
export function createAnalysisButton(container, text, onClick, options = {}) {
    const target = typeof container === 'string' ? document.getElementById(container) : container;
    if (!target) return;

    const iconClass = options.icon || 'fas fa-play';
    const btnId = options.id || `run-analysis-btn-${Date.now()}`;
    const btnColor = options.color || '#1e90ff';

    // 既存のボタンがあれば削除（再描画時など）
    if (options.id) {
        const existingBtn = document.getElementById(options.id);
        if (existingBtn) existingBtn.remove();
    }

    const button = document.createElement('button');
    button.id = btnId;
    button.className = 'btn-analysis'; // Use the CSS class

    // Only set the dynamic background color with inline style
    button.style.backgroundColor = btnColor;

    button.innerHTML = `<i class="${iconClass}"></i> ${text}`;

    button.addEventListener('click', onClick);

    target.appendChild(button);
    return button;
}

/**
 * 図表（グラフ・結果の表）に使う、研究論文向けのフォント。
 * 欧文は Times New Roman、和文は各端末の明朝体（Mac：ヒラギノ明朝、Windows：游明朝、
 * Chromebook など：Google Fonts から読み込む Noto Serif JP）。
 */
export const CHART_FONT_FAMILY = "'Times New Roman', 'Hiragino Mincho ProN', 'Yu Mincho', 'YuMincho', '游明朝', 'Noto Serif JP', 'Noto Serif CJK JP', serif";

/**
 * 学術論文スタイルのPlotlyレイアウト設定を返す。
 * 森山(2023)の図表スタイルに準拠: セリフフォント、白背景、控えめなグリッド線。
 * 返り値はPlotly.newPlot()のlayout引数にスプレッド構文でマージして使用する。
 * @param {Object} overrides - 上書きしたいレイアウトプロパティ
 * @returns {Object} 学術的Plotlyレイアウト設定
 */
export function getAcademicLayout(overrides = {}) {
    const baseFont = {
        family: CHART_FONT_FAMILY,
        size: 13,
        color: '#1a1a1a'
    };
    const base = {
        font: baseFont,
        paper_bgcolor: 'white',
        plot_bgcolor: 'white',
        xaxis: {
            linecolor: '#333',
            linewidth: 1,
            mirror: true,
            automargin: true,
            gridcolor: '#e0e0e0',
            gridwidth: 1,
            zeroline: false,
            tickfont: { ...baseFont, size: 12 },
            title: { font: { ...baseFont, size: 13 } }
        },
        yaxis: {
            linecolor: '#333',
            linewidth: 1,
            mirror: true,
            automargin: true,
            gridcolor: '#e0e0e0',
            gridwidth: 1,
            zeroline: false,
            tickfont: { ...baseFont, size: 12 },
            title: { font: { ...baseFont, size: 13 } }
        },
        margin: { t: 50, b: 80, l: 70, r: 30 }
    };
    const layout = deepMergeLayout(base, overrides);
    const titleText = typeof layout.title === 'string'
        ? layout.title
        : layout.title?.text;
    if (titleText) {
        const titleOptions = typeof layout.title === 'object' ? layout.title : {};
        // タイトルはグラフ領域の枠のすぐ上（下端を枠の上端にそろえ、少しすき間をあける）に置く。
        // automargin で上の余白が自動で広がるので、枠線や有意差の記号と重ならない。
        layout.title = {
            automargin: true,
            yref: 'paper',
            y: 1,
            yanchor: 'bottom',
            pad: { b: 14 },
            ...titleOptions,
            text: titleText
        };
    }
    return layout;
}

function deepMergeLayout(base, overrides) {
    const result = { ...base };
    for (const key of Object.keys(overrides)) {
        if (overrides[key] && typeof overrides[key] === 'object' && !Array.isArray(overrides[key]) && base[key] && typeof base[key] === 'object') {
            result[key] = deepMergeLayout(base[key], overrides[key]);
        } else {
            result[key] = overrides[key];
        }
    }
    return result;
}

/**
 * 学術論文向け配色パレット（森山スタイル準拠）。
 * 控えめでモノクロ印刷にも対応しやすいカラーセット。
 */
export const academicColors = {
    primary: '#2c5f8a',
    secondary: '#6b9bc3',
    tertiary: '#a3c4dc',
    accent: '#d4544a',
    neutral: '#7f8c8d',
    palette: ['#2c5f8a', '#d4544a', '#6b9bc3', '#e8a838', '#7f8c8d', '#5b8c5a', '#9b6b9b', '#c97c5e'],
    barFill: 'rgba(44, 95, 138, 0.7)',
    barLine: 'rgba(44, 95, 138, 1.0)',
    boxFill: 'rgba(107, 155, 195, 0.5)',
    boxLine: 'rgba(44, 95, 138, 1.0)',
    heatmapScale: [[0, '#f7fbff'], [0.25, '#c6dbef'], [0.5, '#6baed6'], [0.75, '#2171b5'], [1, '#08306b']],
    divergingScale: [[0, '#b2182b'], [0.25, '#ef8a62'], [0.5, '#f7f7f7'], [0.75, '#67a9cf'], [1, '#2166ac']]
};

export function contingencyHeatmap(observed, rowKeys, colKeys, label = '度数', percent = false) {
    const caption = translateText(label);
    const trace = {
        type: 'heatmap', z: observed, x: colKeys.map(String), y: rowKeys.map(String),
        colorscale: academicColors.heatmapScale,
        colorbar: { title: caption, thickness: 14, ticksuffix: percent ? '%' : '' },
        hovertemplate: `%{y} × %{x}<br>${caption}: %{z${percent ? ':.1f' : ''}}${percent ? '%' : ''}<extra></extra>`
    };
    // Let Plotly size the labels and contrast them with the cell background.
    if (colKeys.length <= 20 && rowKeys.length <= 25) {
        trace.texttemplate = percent ? '%{z:.1f}%' : '%{z}';
        trace.textfont = { size: 15 };
    }
    return trace;
}

const ACCESSIBLE_BAR_PATTERNS = ['', '/', '\\', 'x', '.', '-', '|', '+'];
const ACCESSIBLE_MARKER_SYMBOLS = [
    'circle', 'square', 'diamond', 'cross', 'triangle-up', 'triangle-down', 'x', 'star'
];
const ACCESSIBLE_LINE_DASHES = ['solid', 'dash', 'dot', 'dashdot', 'longdash', 'longdashdot'];

/**
 * 系列の区別を色だけに依存させないPlotlyスタイルを補う。
 * 呼び出し側で明示された模様・線種・記号は上書きしない。
 */
export function ensureAccessiblePlotlyStyles(data) {
    if (!Array.isArray(data)) return data;
    const visibleTraces = data.filter(trace => trace && trace.visible !== false && trace.visible !== 'legendonly');
    const barTraces = visibleTraces.filter(trace => trace.type === 'bar');
    const namedSeries = visibleTraces.filter(trace => (
        typeof trace.name === 'string'
        && trace.name.trim()
        && trace.showlegend !== false
    ));

    return data.map((trace, traceIndex) => {
        if (!trace || typeof trace !== 'object') return trace;
        const next = { ...trace };

        if (trace.type === 'bar') {
            const marker = { ...(trace.marker || {}) };
            const existingPattern = { ...(marker.pattern || {}) };
            const colorCount = Array.isArray(marker.color) ? marker.color.length : 0;
            if (existingPattern.shape === undefined) {
                if (barTraces.length > 1) {
                    const barIndex = barTraces.indexOf(trace);
                    existingPattern.shape = ACCESSIBLE_BAR_PATTERNS[
                        Math.max(0, barIndex) % ACCESSIBLE_BAR_PATTERNS.length
                    ];
                } else if (colorCount > 1) {
                    existingPattern.shape = marker.color.map((_, index) => (
                        ACCESSIBLE_BAR_PATTERNS[index % ACCESSIBLE_BAR_PATTERNS.length]
                    ));
                }
            }
            if (existingPattern.shape !== undefined) {
                marker.pattern = {
                    fillmode: 'overlay',
                    fgopacity: 0.75,
                    solidity: 0.22,
                    ...existingPattern
                };
            }
            marker.line = {
                color: '#334155',
                ...(marker.line || {}),
                width: Math.max(1, Number(marker.line?.width) || 0)
            };
            next.marker = marker;
        }

        if (namedSeries.length > 1 && namedSeries.includes(trace)) {
            const seriesIndex = namedSeries.indexOf(trace);
            const mode = String(trace.mode || '');
            if ((trace.type === 'scatter' || !trace.type) && mode.includes('lines')) {
                next.line = {
                    ...(trace.line || {}),
                    dash: trace.line?.dash
                        ?? ACCESSIBLE_LINE_DASHES[seriesIndex % ACCESSIBLE_LINE_DASHES.length]
                };
            }
            if ((trace.type === 'scatter' || !trace.type) && mode.includes('markers')) {
                next.marker = {
                    ...(next.marker || trace.marker || {}),
                    symbol: trace.marker?.symbol
                        ?? ACCESSIBLE_MARKER_SYMBOLS[seriesIndex % ACCESSIBLE_MARKER_SYMBOLS.length]
                };
            }
        }

        return next;
    });
}

function withAlpha(color, alpha) {
    const value = String(color || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(value)) {
        const red = Number.parseInt(value.slice(1, 3), 16);
        const green = Number.parseInt(value.slice(3, 5), 16);
        const blue = Number.parseInt(value.slice(5, 7), 16);
        return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
    }
    return value || academicColors.boxFill;
}

/**
 * Creates Plotly box traces from raw observations while preserving grouped
 * category and legend semantics.
 *
 * @param {Array<{name?: string, color?: string, groups: Array<{label: string, values: number[]}>}>} series
 * @param {{showLegend?: boolean, pointLimit?: number}} options
 * @returns {{traces: Object[], minimum: number|null, maximum: number|null, count: number}}
 */
export function createBoxPlotView(series, options = {}) {
    let minimum = Infinity;
    let maximum = -Infinity;
    let count = 0;
    const pointLimit = Number.isFinite(Number(options.pointLimit))
        ? Math.max(0, Number(options.pointLimit))
        : 120;

    const traces = (Array.isArray(series) ? series : []).map((item, seriesIndex) => {
        const x = [];
        const y = [];
        (Array.isArray(item?.groups) ? item.groups : []).forEach(group => {
            (Array.isArray(group?.values) ? group.values : []).forEach(value => {
                const numeric = Number(value);
                if (!Number.isFinite(numeric)) return;
                x.push(String(group.label));
                y.push(numeric);
                minimum = Math.min(minimum, numeric);
                maximum = Math.max(maximum, numeric);
                count++;
            });
        });

        const color = item?.color
            || academicColors.palette[seriesIndex % academicColors.palette.length];
        return {
            x,
            y,
            type: 'box',
            name: String(item?.name || ''),
            showlegend: options.showLegend ?? Boolean(item?.name),
            boxpoints: y.length <= pointLimit ? 'all' : 'outliers',
            jitter: 0.24,
            pointpos: 0,
            marker: {
                color,
                opacity: 0.72,
                size: 5,
                line: { color, width: 0.6 }
            },
            fillcolor: withAlpha(color, 0.28),
            line: { color, width: 1.5 },
            hovertemplate: '%{x}<br>%{y}<extra>%{fullData.name}</extra>'
        };
    }).filter(trace => trace.y.length > 0);

    return {
        traces,
        minimum: Number.isFinite(minimum) ? minimum : null,
        maximum: Number.isFinite(maximum) ? maximum : null,
        count
    };
}

/**
 * Creates a standardized configuration object for Plotly charts.
 * Enables PNG download with a custom filename based on analysis name, variables, and timestamp.
 *
 * @param {string} analysisName - The name of the analysis (e.g., 't検定', '相関分析').
 * @param {string|string[]} variables - Variable name(s) involved in the plot.
 * @returns {Object} The Plotly configuration object.
 */
export function createPlotlyConfig(analysisName, variables) {
    const now = new Date();
    const dateStr = now.getFullYear() +
        ('0' + (now.getMonth() + 1)).slice(-2) +
        ('0' + now.getDate()).slice(-2) + '-' +
        ('0' + now.getHours()).slice(-2) +
        ('0' + now.getMinutes()).slice(-2);

    let varStr = '';
    if (Array.isArray(variables)) {
        varStr = variables.slice(0, 3).join('_');
        if (variables.length > 3) varStr += '_etc';
    } else {
        varStr = variables;
    }

    const filename = `${analysisName}_${varStr}_${dateStr}`;

    return {
        responsive: true,
        displayModeBar: true,
        displaylogo: false,
        toImageButtonOptions: {
            format: 'png',
            filename: filename,
            height: 800,
            width: 1200,
            scale: 2
        },
        modeBarButtonsToRemove: ['lasso2d', 'select2d']
    };
}

const visualizationEditorInstallations = new WeakMap();
const capturedPlotSpecs = new WeakMap();
const plotEditorStates = new WeakMap();
const plotViewRegistrations = new WeakMap();
const VISUALIZATION_ASPECT_RATIOS = Object.freeze({
    '16:9': 16 / 9,
    '4:3': 4 / 3,
    '3:2': 3 / 2,
    '1:1': 1
});
const DEFAULT_CUSTOM_ASPECT_RATIO = Object.freeze({
    width: 16,
    height: 9
});
const RATIO_VISUALIZATION_HEIGHT_LIMITS = Object.freeze({
    minimum: 120,
    maximum: 2000
});
let visualizationEditorSequence = 0;

function clonePlotlyViewValue(value) {
    if (typeof structuredClone === 'function') {
        try {
            return structuredClone(value);
        } catch {
            // Plotly specifications used here are plain objects; fall through.
        }
    }
    if (Array.isArray(value)) return value.map(clonePlotlyViewValue);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [key, clonePlotlyViewValue(child)])
        );
    }
    return value;
}

function normalizePlotlyViewRegistration(options) {
    const views = (Array.isArray(options?.views) ? options.views : [])
        .filter(view => (
            view
            && String(view.key || '').trim()
            && Array.isArray(view.data)
            && view.layout
        ))
        .map(view => ({
            key: String(view.key),
            label: String(view.label || view.key),
            data: view.data,
            layout: view.layout,
            config: view.config || {},
            labels: {
                title: String(view.labels?.title || ''),
                x: String(view.labels?.x || ''),
                y: String(view.labels?.y || '')
            }
        }));
    if (views.length < 2) return null;

    const requestedDefault = String(options?.defaultView || '');
    const defaultView = views.some(view => view.key === requestedDefault)
        ? requestedDefault
        : views[0].key;
    return { views, defaultView };
}

/**
 * Registers semantically valid alternative representations for one Plotly
 * figure. The common figure editor renders the selector and keeps label,
 * range, and size edits while switching views.
 *
 * @param {HTMLElement|string} target
 * @param {{defaultView?: string, views: Object[]}} options
 * @returns {boolean}
 */
export function registerPlotlyViewOptions(target, options) {
    const plot = typeof target === 'string' ? document.getElementById(target) : target;
    const registration = normalizePlotlyViewRegistration(options);
    if (!plot || !registration) return false;

    plotViewRegistrations.set(plot, registration);
    plot.dataset.visualizationView = registration.defaultView;
    const state = plotEditorStates.get(plot);
    if (state) attachPlotlyViewControls(state, registration);
    return true;
}

function ensurePlotlyAnnotationSpace(layout) {
    const nextLayout = layout || {};
    const annotations = Array.isArray(nextLayout.annotations) ? nextLayout.annotations : [];
    const hasBottomTitle = annotations.some(annotation =>
        annotation?._annotationType === 'bottomTitle' && annotation.visible !== false
    );
    const hasVerticalTitle = annotations.some(annotation =>
        annotation?._annotationType === 'tategaki' && annotation.visible !== false
    );

    if (hasBottomTitle || hasVerticalTitle) {
        nextLayout.margin = { ...(nextLayout.margin || {}) };
        if (hasBottomTitle) {
            nextLayout.margin.b = Math.max(Number(nextLayout.margin.b) || 0, 120);
        }
        if (hasVerticalTitle) {
            nextLayout.margin.l = Math.max(Number(nextLayout.margin.l) || 0, 90);
        }
    }

    // Reserve space on the first paint, before the figure editor is attached.
    const space = comparisonSpace(annotations);
    if (space && nextLayout.yaxis?.range) {
        const margins = (nextLayout.margin?.t ?? 100) + (nextLayout.margin?.b ?? 80);
        const height = Math.max(nextLayout.height || 450, margins + space.minimumHeight);
        const minimum = nextLayout._recommendedMinY ?? nextLayout.yaxis.range[0];
        const maximum = space.maximumFor(minimum, height - margins);
        // Plotly mutates the live layout. Keep the registered bar/box template
        // independent so returning to automatic limits restores the data bounds.
        return {
            ...nextLayout, height, _recommendedMinY: minimum, _recommendedMaxY: maximum,
            yaxis: { ...nextLayout.yaxis, autorange: false, range: [minimum, maximum] }
        };
    }
    return nextLayout;
}

function installPlotlySpecCapture() {
    if (!window.Plotly || window.Plotly.__easyStatSpecCaptureInstalled) return;

    const originalNewPlot = window.Plotly.newPlot;
    window.Plotly.newPlot = function easyStatNewPlot(graphDiv, data, layout, config) {
        const target = typeof graphDiv === 'string'
            ? document.getElementById(graphDiv)
            : graphDiv;
        const normalizedData = ensureAccessiblePlotlyStyles(data);
        const normalizedLayout = ensurePlotlyAnnotationSpace(layout || {});
        const spec = { data: normalizedData, layout: normalizedLayout, config };
        const existingState = target ? plotEditorStates.get(target) : null;
        const reapplyEditorState = Boolean(existingState && !existingState.isEditorRedraw);
        const args = Array.from(arguments);
        args[1] = normalizedData;
        args[2] = normalizedLayout;
        const result = originalNewPlot.apply(this, args);
        if (target) {
            target.__easyStatPlotSpec = spec;
            capturedPlotSpecs.set(target, spec);
            if (existingState) existingState.plotSpec = spec;
        }
        if (result?.then) {
            result.then(resolvedTarget => {
                if (resolvedTarget) {
                    resolvedTarget.__easyStatPlotSpec = spec;
                    capturedPlotSpecs.set(resolvedTarget, spec);
                    if (existingState) {
                        existingState.target = resolvedTarget;
                        existingState.plotSpec = spec;
                        plotEditorStates.set(resolvedTarget, existingState);
                    }
                }
                if (reapplyEditorState && existingState) {
                    queueMicrotask(() => applyPlotEditorState(existingState));
                }
            }).catch(() => {
                // The original Plotly promise remains authoritative for error handling.
            });
        }
        return result;
    };
    window.Plotly.__easyStatSpecCaptureInstalled = true;
}

function getTitleText(title) {
    const text = typeof title === 'string'
        ? title
        : (title && typeof title.text === 'string' ? title.text : '');
    return /^Click to enter (?:X axis|Y axis|plot) title$/i.test(text.trim()) ? '' : text;
}

function toEditableLabel(value, joinBreaks = ' ') {
    return String(value || '')
        .replace(/<br\s*\/?>/gi, joinBreaks)
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, joinBreaks ? ' ' : '')
        .trim();
}

function findNearbyHeadingText(element, root) {
    const labelledBy = element.getAttribute?.('aria-labelledby');
    if (labelledBy) {
        const labelledElement = document.getElementById(labelledBy);
        const labelledText = labelledElement?.textContent?.trim();
        if (labelledText) return labelledText;
    }

    let current = element;
    while (current && current !== root) {
        let sibling = current.previousElementSibling;
        while (sibling) {
            const heading = sibling.matches?.('h2, h3, h4, h5, h6')
                ? sibling
                : sibling.querySelector?.('h2, h3, h4, h5, h6');
            const text = heading?.textContent?.trim();
            if (text) return text;
            sibling = sibling.previousElementSibling;
        }
        current = current.parentElement;
    }

    const panelHeading = element.closest?.('section, article, .result-section, .analysis-section')
        ?.querySelector('h2, h3, h4, h5, h6')
        ?.textContent
        ?.trim();
    return panelHeading || '';
}

function createVisualizationEditorShell(kind, summaryText) {
    const details = document.createElement('details');
    details.className = 'visualization-item-editor';
    details.dataset.editorKind = kind;

    const summary = document.createElement('summary');
    const icon = document.createElement('i');
    icon.className = kind === 'table' ? 'fas fa-table' : 'fas fa-sliders-h';
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = summaryText;
    summary.append(icon, label);

    const body = document.createElement('div');
    body.className = 'visualization-item-editor-body';
    const fields = document.createElement('div');
    fields.className = 'visualization-item-editor-fields';
    body.appendChild(fields);
    details.append(summary, body);

    return { details, body, fields };
}

function appendVisualizationTextField(fields, options) {
    const idPrefix = `visualization-editor-${++visualizationEditorSequence}`;
    const field = document.createElement('div');
    field.className = 'visualization-item-editor-field';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'visualization-item-editor-toggle';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = `${idPrefix}-visible`;
    checkbox.checked = options.checked;
    checkbox.dataset.visualizationControl = options.key;
    const toggleText = document.createElement('span');
    toggleText.textContent = options.label;
    toggleLabel.htmlFor = checkbox.id;
    toggleLabel.append(checkbox, toggleText);

    const input = document.createElement('input');
    input.type = 'text';
    input.id = `${idPrefix}-text`;
    input.className = 'visualization-item-editor-input';
    input.value = options.value;
    input.placeholder = options.placeholder || '';
    const editableName = options.inputLabel || options.label.replace(/を表示$/, '');
    input.setAttribute('aria-label', `${editableName}を編集`);
    input.dataset.visualizationInput = options.key;

    field.append(toggleLabel, input);
    fields.appendChild(field);
    return { checkbox, input };
}

function appendVisualizationToggle(fields, options) {
    const id = `visualization-editor-${++visualizationEditorSequence}-visible`;
    const field = document.createElement('div');
    field.className = 'visualization-item-editor-field visualization-item-editor-field-compact';

    const label = document.createElement('label');
    label.className = 'visualization-item-editor-toggle';
    label.htmlFor = id;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = id;
    checkbox.checked = options.checked;
    checkbox.dataset.visualizationControl = options.key;
    const text = document.createElement('span');
    text.textContent = options.label;
    label.append(checkbox, text);
    field.appendChild(label);
    fields.appendChild(field);
    return checkbox;
}

function appendVisualizationSelectField(fields, options) {
    const id = `visualization-editor-${++visualizationEditorSequence}-select`;
    const field = document.createElement('div');
    field.className = 'visualization-item-editor-field';
    field.dataset.visualizationSelectField = options.key;

    const label = document.createElement('label');
    label.htmlFor = id;
    label.className = 'visualization-item-editor-label';
    label.textContent = options.label;

    const select = document.createElement('select');
    select.id = id;
    select.className = 'visualization-item-editor-input';
    select.dataset.visualizationInput = options.key;
    (options.options || []).forEach(option => {
        const element = document.createElement('option');
        element.value = option.value;
        element.textContent = option.label;
        select.appendChild(element);
    });
    select.value = options.value;

    field.append(label, select);
    fields.appendChild(field);
    return { field, select };
}

function appendVisualizationAxisRangeFields(fields, descriptors) {
    const editableDescriptors = descriptors.filter(Boolean);
    if (editableDescriptors.length === 0) return null;

    const idPrefix = `visualization-editor-${++visualizationEditorSequence}-axis-range`;
    const group = document.createElement('fieldset');
    group.className = 'visualization-item-editor-axis-range';
    const legend = document.createElement('legend');
    legend.textContent = '軸の表示範囲';
    const controls = document.createElement('div');
    controls.className = 'visualization-axis-range-controls';
    const rows = new Map();

    editableDescriptors.forEach(descriptor => {
        const row = document.createElement('div');
        row.className = 'visualization-axis-range-row';
        row.dataset.axisKey = descriptor.key;

        const axisLabel = document.createElement('span');
        axisLabel.className = 'visualization-axis-range-name';
        axisLabel.textContent = descriptor.label;

        const autoLabel = document.createElement('label');
        autoLabel.className = 'visualization-item-editor-toggle visualization-axis-range-auto';
        const autoCheckbox = document.createElement('input');
        autoCheckbox.type = 'checkbox';
        autoCheckbox.id = `${idPrefix}-${descriptor.key}-auto`;
        autoCheckbox.checked = descriptor.initialAuto;
        autoCheckbox.dataset.visualizationInput = `${descriptor.key}-range-auto`;
        const autoText = document.createElement('span');
        autoText.textContent = '自動';
        autoLabel.htmlFor = autoCheckbox.id;
        autoLabel.append(autoCheckbox, autoText);

        const createRangePart = (kind, labelText, value) => {
            const label = document.createElement('label');
            label.className = 'visualization-axis-range-part';
            label.htmlFor = `${idPrefix}-${descriptor.key}-${kind}`;
            const text = document.createElement('span');
            text.textContent = labelText;
            const input = document.createElement('input');
            input.type = descriptor.inputType;
            input.id = `${idPrefix}-${descriptor.key}-${kind}`;
            input.className = 'visualization-item-editor-input';
            input.value = value;
            input.disabled = descriptor.initialAuto;
            input.dataset.visualizationInput = `${descriptor.key}-range-${kind}`;
            input.setAttribute('aria-label', `${descriptor.label}の${labelText}`);
            if (descriptor.inputType === 'number') {
                input.step = 'any';
                input.inputMode = 'decimal';
            } else {
                input.placeholder = '例: 2026-07-29';
            }
            label.append(text, input);
            return { label, input };
        };

        const minimumPart = createRangePart(
            'min',
            '最小値',
            descriptor.initialDisplayRange[0]
        );
        const maximumPart = createRangePart(
            'max',
            '最大値',
            descriptor.initialDisplayRange[1]
        );
        const error = document.createElement('output');
        error.className = 'visualization-axis-range-error';
        error.id = `${idPrefix}-${descriptor.key}-error`;
        error.hidden = true;
        error.setAttribute('aria-live', 'polite');
        minimumPart.input.setAttribute('aria-describedby', error.id);
        maximumPart.input.setAttribute('aria-describedby', error.id);

        row.append(
            axisLabel,
            autoLabel,
            minimumPart.label,
            maximumPart.label,
            error
        );
        controls.appendChild(row);
        rows.set(descriptor.key, {
            descriptor,
            autoCheckbox,
            minimumInput: minimumPart.input,
            maximumInput: maximumPart.input,
            error
        });
    });

    group.append(legend, controls);
    fields.appendChild(group);
    return { group, rows };
}

// 図の大きさの範囲（横幅は親要素に対する%、縦幅はpx）
const VISUALIZATION_MIN_WIDTH_PERCENT = 30;
const VISUALIZATION_MIN_HEIGHT = 240;
const VISUALIZATION_MAX_HEIGHT = 1000;

function appendVisualizationSizeFields(fields, options) {
    const idPrefix = `visualization-editor-${++visualizationEditorSequence}-size`;
    const group = document.createElement('fieldset');
    group.className = 'visualization-item-editor-size';
    const legend = document.createElement('legend');
    legend.textContent = '大きさ・縦横比';
    const controls = document.createElement('div');
    controls.className = 'visualization-size-controls';

    const widthControl = document.createElement('div');
    widthControl.className = 'visualization-size-control';
    const widthLabel = document.createElement('label');
    widthLabel.htmlFor = `${idPrefix}-width`;
    widthLabel.textContent = '横幅';
    const widthRow = document.createElement('div');
    widthRow.className = 'visualization-size-range';
    const widthInput = document.createElement('input');
    widthInput.type = 'range';
    widthInput.id = `${idPrefix}-width`;
    widthInput.min = String(VISUALIZATION_MIN_WIDTH_PERCENT);
    widthInput.max = '100';
    widthInput.step = '1';
    widthInput.value = String(options.widthPercent);
    widthInput.dataset.visualizationInput = 'width';
    const widthOutput = document.createElement('output');
    widthOutput.htmlFor = widthInput.id;
    widthOutput.textContent = `${options.widthPercent}%`;
    widthRow.append(widthInput, widthOutput);
    widthControl.append(widthLabel, widthRow);

    const ratioControl = document.createElement('div');
    ratioControl.className = 'visualization-size-control';
    const ratioLabel = document.createElement('label');
    ratioLabel.htmlFor = `${idPrefix}-ratio`;
    ratioLabel.textContent = '縦横比';
    const ratioSelect = document.createElement('select');
    ratioSelect.id = `${idPrefix}-ratio`;
    ratioSelect.className = 'visualization-item-editor-input';
    ratioSelect.dataset.visualizationInput = 'aspect-ratio';
    [
        ['auto', '自動（元の比率）'],
        ['16:9', '16:9（横長）'],
        ['4:3', '4:3（標準）'],
        ['3:2', '3:2'],
        ['1:1', '1:1（正方形）'],
        ['custom-ratio', '任意比率を入力'],
        ['custom', '高さを直接指定']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        ratioSelect.appendChild(option);
    });
    ratioSelect.value = options.aspectRatio || 'auto';

    const ratioInputs = document.createElement('div');
    ratioInputs.className = 'visualization-ratio-inputs';
    ratioInputs.hidden = ratioSelect.value !== 'custom-ratio';

    const ratioWidthLabel = document.createElement('label');
    ratioWidthLabel.className = 'visualization-ratio-part';
    ratioWidthLabel.htmlFor = `${idPrefix}-ratio-width`;
    const ratioWidthText = document.createElement('span');
    ratioWidthText.textContent = '横';
    const ratioWidthInput = document.createElement('input');
    ratioWidthInput.type = 'number';
    ratioWidthInput.id = `${idPrefix}-ratio-width`;
    ratioWidthInput.className = 'visualization-item-editor-input';
    ratioWidthInput.min = '0.1';
    ratioWidthInput.max = '100';
    ratioWidthInput.step = 'any';
    ratioWidthInput.inputMode = 'decimal';
    ratioWidthInput.value = formatVisualizationRatioPart(
        options.customRatioWidth ?? DEFAULT_CUSTOM_ASPECT_RATIO.width
    );
    ratioWidthInput.disabled = ratioInputs.hidden;
    ratioWidthInput.dataset.visualizationInput = 'ratio-width';
    ratioWidthInput.setAttribute('aria-label', '横の比率');
    ratioWidthLabel.append(ratioWidthText, ratioWidthInput);

    const ratioSeparator = document.createElement('span');
    ratioSeparator.className = 'visualization-ratio-separator';
    ratioSeparator.textContent = ':';
    ratioSeparator.setAttribute('aria-hidden', 'true');

    const ratioHeightLabel = document.createElement('label');
    ratioHeightLabel.className = 'visualization-ratio-part';
    ratioHeightLabel.htmlFor = `${idPrefix}-ratio-height`;
    const ratioHeightText = document.createElement('span');
    ratioHeightText.textContent = '縦';
    const ratioHeightInput = document.createElement('input');
    ratioHeightInput.type = 'number';
    ratioHeightInput.id = `${idPrefix}-ratio-height`;
    ratioHeightInput.className = 'visualization-item-editor-input';
    ratioHeightInput.min = '0.1';
    ratioHeightInput.max = '100';
    ratioHeightInput.step = 'any';
    ratioHeightInput.inputMode = 'decimal';
    ratioHeightInput.value = formatVisualizationRatioPart(
        options.customRatioHeight ?? DEFAULT_CUSTOM_ASPECT_RATIO.height
    );
    ratioHeightInput.disabled = ratioInputs.hidden;
    ratioHeightInput.dataset.visualizationInput = 'ratio-height';
    ratioHeightInput.setAttribute('aria-label', '縦の比率');
    ratioHeightLabel.append(ratioHeightText, ratioHeightInput);

    ratioInputs.append(ratioWidthLabel, ratioSeparator, ratioHeightLabel);
    ratioControl.append(ratioLabel, ratioSelect, ratioInputs);

    const heightControl = document.createElement('div');
    heightControl.className = 'visualization-size-control';
    const heightLabel = document.createElement('label');
    heightLabel.htmlFor = `${idPrefix}-height`;
    heightLabel.textContent = '縦幅（px）';
    const heightRow = document.createElement('div');
    heightRow.className = 'visualization-size-range';
    const heightRange = document.createElement('input');
    heightRange.type = 'range';
    heightRange.min = String(VISUALIZATION_MIN_HEIGHT);
    heightRange.max = String(VISUALIZATION_MAX_HEIGHT);
    heightRange.step = '10';
    heightRange.value = String(options.height);
    heightRange.dataset.visualizationInput = 'height-range';
    heightRange.setAttribute('aria-label', '縦幅（スライダー）');
    const heightInput = document.createElement('input');
    heightInput.type = 'number';
    heightInput.id = `${idPrefix}-height`;
    heightInput.className = 'visualization-item-editor-input';
    heightInput.min = String(VISUALIZATION_MIN_HEIGHT);
    heightInput.max = String(VISUALIZATION_MAX_HEIGHT);
    heightInput.step = '10';
    heightInput.value = String(options.height);
    heightInput.dataset.visualizationInput = 'height';
    heightRow.append(heightRange, heightInput);
    heightControl.append(heightLabel, heightRow);

    controls.append(widthControl, ratioControl, heightControl);
    group.append(legend, controls);
    fields.appendChild(group);
    return {
        widthInput,
        widthOutput,
        ratioSelect,
        ratioInputs,
        ratioWidthInput,
        ratioHeightInput,
        heightRange,
        heightInput
    };
}

function clampVisualizationValue(value, minimum, maximum, fallback) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(maximum, Math.max(minimum, numeric));
}

function normalizeVisualizationRatioPart(value, fallback) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
    return Math.round(Math.min(100, Math.max(0.1, numeric)) * 1000) / 1000;
}

function formatVisualizationRatioPart(value) {
    return String(Number(normalizeVisualizationRatioPart(value, 1).toFixed(3)));
}

function getVisualizationParentWidth(target) {
    const parent = target?.parentElement;
    if (!parent) return Math.max(target?.getBoundingClientRect().width || 0, 1);
    const style = window.getComputedStyle(parent);
    const horizontalPadding = (Number.parseFloat(style.paddingLeft) || 0)
        + (Number.parseFloat(style.paddingRight) || 0);
    const clientWidth = parent.clientWidth || parent.getBoundingClientRect().width;
    return Math.max(clientWidth - horizontalPadding, 1);
}

function getVisualizationSizeDefaults(target, fallbackHeight = 420) {
    const rect = target.getBoundingClientRect();
    const availableWidth = getVisualizationParentWidth(target);
    const width = Math.max(rect.width || availableWidth, 1);
    const height = clampVisualizationValue(
        Math.round(rect.height || fallbackHeight),
        240,
        1000,
        fallbackHeight
    );
    const widthPercent = clampVisualizationValue(
        Math.round((width / availableWidth) * 100 / 5) * 5,
        VISUALIZATION_MIN_WIDTH_PERCENT,
        100,
        100
    );
    return {
        widthPercent,
        height,
        aspectRatio: width / Math.max(height, 1)
    };
}

function resolveVisualizationDimensions(target, controls, defaults) {
    const availableWidth = getVisualizationParentWidth(target);
    const widthPercent = Math.round(clampVisualizationValue(
        controls.widthInput.value,
        VISUALIZATION_MIN_WIDTH_PERCENT,
        100,
        defaults.widthPercent
    ));
    const minimumWidth = Math.min(280, availableWidth);
    const width = Math.round(Math.max(
        minimumWidth,
        availableWidth * widthPercent / 100
    ));
    const ratioKey = controls.ratioSelect.value;
    const usesCustomRatio = ratioKey === 'custom-ratio';
    const ratioWidth = normalizeVisualizationRatioPart(
        controls.ratioWidthInput.value,
        DEFAULT_CUSTOM_ASPECT_RATIO.width
    );
    const ratioHeight = normalizeVisualizationRatioPart(
        controls.ratioHeightInput.value,
        DEFAULT_CUSTOM_ASPECT_RATIO.height
    );
    const ratio = ratioKey === 'auto'
        ? defaults.aspectRatio
        : (usesCustomRatio
            ? ratioWidth / ratioHeight
            : VISUALIZATION_ASPECT_RATIOS[ratioKey]);
    let height;
    if (ratioKey === 'custom') {
        height = clampVisualizationValue(
            controls.heightInput.value,
            VISUALIZATION_MIN_HEIGHT,
            VISUALIZATION_MAX_HEIGHT,
            defaults.height
        );
    } else {
        const responsiveAutoMinimum = target.classList.contains('tm-network-canvas') && width < 560
            ? 540
            : (width < 360 ? 320 : (width < 560 ? 300 : 240));
        const heightLimits = ratioKey === 'auto'
            ? { minimum: responsiveAutoMinimum, maximum: 1000 }
            : RATIO_VISUALIZATION_HEIGHT_LIMITS;
        height = clampVisualizationValue(
            Math.round(width / Math.max(ratio || defaults.aspectRatio, 0.1)),
            heightLimits.minimum,
            heightLimits.maximum,
            defaults.height
        );
    }

    controls.widthInput.value = String(widthPercent);
    controls.widthOutput.textContent = formatVisualizationWidth(widthPercent, width);
    controls.ratioInputs.hidden = !usesCustomRatio;
    controls.ratioWidthInput.disabled = !usesCustomRatio;
    controls.ratioHeightInput.disabled = !usesCustomRatio;
    controls.ratioWidthInput.value = formatVisualizationRatioPart(ratioWidth);
    controls.ratioHeightInput.value = formatVisualizationRatioPart(ratioHeight);
    if (ratioKey !== 'custom') controls.heightInput.value = String(Math.round(height));
    if (controls.heightRange) controls.heightRange.value = String(Math.round(height));

    return {
        widthPercent,
        width,
        height: Math.round(height),
        aspectRatio: usesCustomRatio
            ? `${formatVisualizationRatioPart(ratioWidth)}:${formatVisualizationRatioPart(ratioHeight)}`
            : ratioKey
    };
}

function applyVisualizationBox(target, dimensions) {
    target.style.boxSizing = 'border-box';
    target.style.width = `${dimensions.width}px`;
    target.style.maxWidth = '100%';
    target.style.height = `${dimensions.height}px`;
    target.style.marginLeft = 'auto';
    target.style.marginRight = 'auto';
    target.dataset.visualWidthPercent = String(dimensions.widthPercent);
    target.dataset.visualAspectRatio = dimensions.aspectRatio;
    target.dataset.visualHeight = String(dimensions.height);
}

function bindVisualizationSizeControls(controls, apply) {
    let timer = null;
    const scheduleApply = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(apply, 80);
    };

    // 縦幅を直接動かしたら、縦横比を「高さを直接指定」に切り替える
    const useDirectHeight = () => {
        if (controls.ratioSelect.value === 'custom') return;
        controls.ratioSelect.value = 'custom';
        controls.ratioInputs.hidden = true;
        controls.ratioWidthInput.disabled = true;
        controls.ratioHeightInput.disabled = true;
    };

    controls.widthInput.addEventListener('input', () => {
        controls.widthOutput.textContent = `${controls.widthInput.value}%`;
        scheduleApply();
    });
    controls.widthInput.addEventListener('change', apply);
    controls.ratioSelect.addEventListener('change', apply);
    controls.ratioWidthInput.addEventListener('input', scheduleApply);
    controls.ratioWidthInput.addEventListener('change', apply);
    controls.ratioHeightInput.addEventListener('input', scheduleApply);
    controls.ratioHeightInput.addEventListener('change', apply);
    controls.heightInput.addEventListener('input', () => {
        useDirectHeight();
        if (controls.heightRange) controls.heightRange.value = controls.heightInput.value;
        scheduleApply();
    });
    controls.heightInput.addEventListener('change', apply);
    controls.heightRange?.addEventListener('input', () => {
        useDirectHeight();
        controls.heightInput.value = controls.heightRange.value;
        scheduleApply();
    });
    controls.heightRange?.addEventListener('change', apply);
}

function formatVisualizationWidth(widthPercent, widthPixels) {
    return `${widthPercent}%（${Math.round(widthPixels)}px）`;
}

/**
 * 図の右下に、ドラッグで大きさを変えるつまみを付ける。
 * 動かした大きさは「図の表示設定」の横幅・縦幅にも反映する（縦横比は「高さを直接指定」になる）。
 * Canvas の図は子要素を持てないため対象外（表示設定の欄で変更できる）。
 */
function attachVisualizationResizeHandle(target, controls, apply) {
    if (!target || target.tagName === 'CANVAS' || !target.isConnected) return;
    const label = getLocale() === 'en'
        ? 'Resize the figure (drag, or use the arrow keys)'
        : '図の大きさを変える（ドラッグ、または矢印キー）';
    const existing = target.querySelector(':scope > .visualization-resize-handle');
    if (existing) {
        // 表示言語を切り替えた後の再描画でも、説明を今の言語にそろえる
        existing.title = label;
        existing.setAttribute('aria-label', label);
        return;
    }
    if (window.getComputedStyle(target).position === 'static') target.style.position = 'relative';

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'visualization-resize-handle';
    handle.title = label;
    handle.setAttribute('aria-label', label);
    handle.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M11 3 3 11M11 7 7 11"/></svg>';

    const setSize = (widthPixels, heightPixels) => {
        const available = getVisualizationParentWidth(target);
        const widthPercent = Math.round(clampVisualizationValue(
            (widthPixels / available) * 100,
            VISUALIZATION_MIN_WIDTH_PERCENT,
            100,
            100
        ));
        const height = Math.round(clampVisualizationValue(
            heightPixels,
            VISUALIZATION_MIN_HEIGHT,
            VISUALIZATION_MAX_HEIGHT,
            VISUALIZATION_MIN_HEIGHT
        ));
        controls.ratioSelect.value = 'custom';
        controls.widthInput.value = String(widthPercent);
        controls.heightInput.value = String(height);
        if (controls.heightRange) controls.heightRange.value = String(height);
    };

    let drag = null;
    let frame = 0;
    const scheduleApply = () => {
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
            frame = 0;
            apply();
        });
    };
    handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        const rect = target.getBoundingClientRect();
        drag = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
        handle.setPointerCapture?.(event.pointerId);
        target.classList.add('is-resizing');
    });
    handle.addEventListener('pointermove', event => {
        if (!drag) return;
        // 図は中央寄せなので、右端をつまみに合わせるには横幅を移動量の2倍だけ変える
        setSize(drag.width + (event.clientX - drag.x) * 2, drag.height + (event.clientY - drag.y));
        scheduleApply();
    });
    const finish = () => {
        if (!drag) return;
        drag = null;
        target.classList.remove('is-resizing');
        apply();
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('keydown', event => {
        const steps = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
        const step = steps[event.key];
        if (!step) return;
        event.preventDefault();
        const rect = target.getBoundingClientRect();
        setSize(rect.width + step[0], rect.height + step[1]);
        apply();
    });
    target.appendChild(handle);
}

function appendBulkTextField(fields, key, labelText, placeholder) {
    const id = `visualization-editor-${++visualizationEditorSequence}-${key}`;
    const field = document.createElement('div');
    field.className = 'visualization-item-editor-field';
    const label = document.createElement('label');
    label.className = 'visualization-item-editor-label';
    label.htmlFor = id;
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = 'text';
    input.id = id;
    input.className = 'visualization-item-editor-input';
    input.dataset.visualizationInput = key;
    input.placeholder = placeholder;
    field.append(label, input);
    fields.appendChild(field);
    return input;
}

function appendBulkAxisRangeRow(container, orientation) {
    const idPrefix = `visualization-editor-${++visualizationEditorSequence}-bulk-${orientation}`;
    const row = document.createElement('div');
    row.className = 'visualization-axis-range-row visualization-bulk-axis-range-row';

    const axisName = document.createElement('span');
    axisName.className = 'visualization-axis-range-name';
    axisName.textContent = `${orientation.toUpperCase()}軸`;

    const mode = document.createElement('select');
    mode.id = `${idPrefix}-mode`;
    mode.className = 'visualization-item-editor-input';
    mode.dataset.visualizationInput = `bulk-${orientation}-range-mode`;
    mode.setAttribute('aria-label', `${orientation.toUpperCase()}軸範囲の一括設定`);
    [
        ['keep', '変更しない'],
        ['auto', '自動'],
        ['manual', '範囲を指定']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        mode.appendChild(option);
    });

    const createInput = (kind, labelText) => {
        const label = document.createElement('label');
        label.className = 'visualization-axis-range-part';
        label.htmlFor = `${idPrefix}-${kind}`;
        const text = document.createElement('span');
        text.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'text';
        input.id = `${idPrefix}-${kind}`;
        input.className = 'visualization-item-editor-input';
        input.dataset.visualizationInput = `bulk-${orientation}-range-${kind}`;
        input.disabled = true;
        input.placeholder = kind === 'min' ? '最小値' : '最大値';
        input.setAttribute('aria-label', `${orientation.toUpperCase()}軸の${labelText}`);
        label.append(text, input);
        return { label, input };
    };
    const minimum = createInput('min', '最小値');
    const maximum = createInput('max', '最大値');
    mode.addEventListener('change', () => {
        const enabled = mode.value === 'manual';
        minimum.input.disabled = !enabled;
        maximum.input.disabled = !enabled;
    });

    row.append(axisName, mode, minimum.label, maximum.label);
    container.appendChild(row);
    return {
        orientation,
        mode,
        minimumInput: minimum.input,
        maximumInput: maximum.input
    };
}

function copyVisualizationSizeControls(source, destination) {
    destination.widthInput.value = source.widthInput.value;
    destination.ratioSelect.value = source.ratioSelect.value;
    destination.ratioWidthInput.value = source.ratioWidthInput.value;
    destination.ratioHeightInput.value = source.ratioHeightInput.value;
    destination.heightInput.value = source.heightInput.value;
}

function findAxisRangeRow(state, orientation) {
    if (!state.axisRangeControls) return null;
    return Array.from(state.axisRangeControls.rows.values()).find(row =>
        String(row.descriptor?.key || '').startsWith(orientation)
    ) || null;
}

function applyBulkAxisRange(state, bulkRow) {
    if (bulkRow.mode.value === 'keep') return false;
    const row = findAxisRangeRow(state, bulkRow.orientation);
    if (!row) return false;

    if (bulkRow.mode.value === 'auto') {
        row.autoCheckbox.checked = true;
        row.minimumInput.disabled = true;
        row.maximumInput.disabled = true;
        return true;
    }

    row.autoCheckbox.checked = false;
    row.minimumInput.disabled = false;
    row.maximumInput.disabled = false;
    row.minimumInput.value = bulkRow.minimumInput.value.trim();
    row.maximumInput.value = bulkRow.maximumInput.value.trim();
    return true;
}

function validateBulkControls(controls) {
    for (const row of controls.axisRows) {
        if (row.mode.value !== 'manual') continue;
        if (!row.minimumInput.value.trim() || !row.maximumInput.value.trim()) {
            return `${row.orientation.toUpperCase()}軸は最小値と最大値の両方を入力してください。`;
        }
    }
    return '';
}

function applyVisualizationBulkSettings(installation, controls) {
    const validationMessage = validateBulkControls(controls);
    if (validationMessage) {
        controls.status.textContent = validationMessage;
        controls.status.dataset.status = 'error';
        return;
    }

    const title = controls.titleInput.value.trim();
    const xLabel = controls.xLabelInput.value.trim();
    const yLabel = controls.yLabelInput.value.trim();
    let changedPlots = 0;
    let changedCanvases = 0;

    installation.plotStates.forEach(state => {
        if (!state.target.isConnected) return;
        let changed = false;
        if (title) {
            state.titleInput.value = title;
            changed = true;
        }
        if (xLabel) {
            state.xInput.value = xLabel;
            changed = true;
        }
        if (yLabel) {
            state.yInput.value = yLabel;
            changed = true;
        }
        controls.axisRows.forEach(row => {
            changed = applyBulkAxisRange(state, row) || changed;
        });
        if (controls.sizeEnabled.checked) {
            copyVisualizationSizeControls(controls.sizeControls, state.sizeControls);
            changed = true;
        }
        if (!changed) return;
        applyPlotEditorState(state);
        changedPlots++;
    });

    installation.sizeStates.forEach(state => {
        if (!state.target.isConnected || state.kind !== 'canvas') return;
        let changed = false;
        if (title && state.titleInput) {
            state.titleInput.value = title;
            changed = true;
        }
        if (controls.sizeEnabled.checked) {
            copyVisualizationSizeControls(controls.sizeControls, state.sizeControls);
            changed = true;
        }
        if (!changed) return;
        state.applySize();
        changedCanvases++;
    });

    const invalidRanges = Array.from(installation.plotStates).filter(state =>
        state.target.isConnected
        && state.axisRangeControls
        && Array.from(state.axisRangeControls.rows.values()).some(row => !row.error.hidden)
    ).length;
    const changedTotal = changedPlots + changedCanvases;
    controls.status.dataset.status = invalidRanges ? 'warning' : 'success';
    controls.status.textContent = invalidRanges
        ? `${changedTotal}件へ反映しました。${invalidRanges}件の軸範囲は各図の注意を確認してください。`
        : (changedTotal
            ? `${changedTotal}件の図へ反映しました。`
            : '変更する項目を入力または選択してください。');
}

function createVisualizationBulkEditor(installation) {
    const editor = createVisualizationEditorShell('bulk', 'タイトル・軸・サイズを一括編集');
    editor.details.classList.add('visualization-bulk-editor');
    editor.details.dataset.editorKind = 'bulk';

    const titleInput = appendBulkTextField(
        editor.fields,
        'bulk-title',
        '共通のグラフタイトル',
        '空欄なら変更しない'
    );
    const xLabelInput = appendBulkTextField(
        editor.fields,
        'bulk-x-label',
        '共通のX軸ラベル',
        '空欄なら変更しない'
    );
    const yLabelInput = appendBulkTextField(
        editor.fields,
        'bulk-y-label',
        '共通のY軸ラベル',
        '空欄なら変更しない'
    );

    const axisGroup = document.createElement('fieldset');
    axisGroup.className = 'visualization-item-editor-axis-range';
    const axisLegend = document.createElement('legend');
    axisLegend.textContent = '軸の表示範囲';
    const axisContainer = document.createElement('div');
    axisContainer.className = 'visualization-axis-range-controls';
    const axisRows = [
        appendBulkAxisRangeRow(axisContainer, 'x'),
        appendBulkAxisRangeRow(axisContainer, 'y')
    ];
    axisGroup.append(axisLegend, axisContainer);
    editor.fields.appendChild(axisGroup);

    const sizeEnabledLabel = document.createElement('label');
    sizeEnabledLabel.className = 'visualization-item-editor-toggle visualization-bulk-size-toggle';
    const sizeEnabled = document.createElement('input');
    sizeEnabled.type = 'checkbox';
    sizeEnabled.dataset.visualizationControl = 'bulk-size-enabled';
    const sizeEnabledText = document.createElement('span');
    sizeEnabledText.textContent = '大きさ・縦横比・高さを一括変更';
    sizeEnabledLabel.append(sizeEnabled, sizeEnabledText);
    editor.fields.appendChild(sizeEnabledLabel);

    const sizeControls = appendVisualizationSizeFields(editor.fields, {
        widthPercent: 100,
        aspectRatio: 'auto',
        height: 420,
        customRatioWidth: DEFAULT_CUSTOM_ASPECT_RATIO.width,
        customRatioHeight: DEFAULT_CUSTOM_ASPECT_RATIO.height
    });
    const updateBulkSizeFields = () => {
        const customRatio = sizeControls.ratioSelect.value === 'custom-ratio';
        sizeControls.ratioInputs.hidden = !customRatio;
        sizeControls.ratioWidthInput.disabled = !customRatio;
        sizeControls.ratioHeightInput.disabled = !customRatio;
        sizeControls.heightRange.value = sizeControls.heightInput.value;
        sizeControls.widthOutput.textContent = `${sizeControls.widthInput.value}%`;
    };
    const enableSize = () => { sizeEnabled.checked = true; };
    const sizeGroup = sizeControls.widthInput.closest('fieldset');
    sizeGroup.addEventListener('input', enableSize);
    sizeGroup.addEventListener('change', enableSize);
    bindVisualizationSizeControls(sizeControls, updateBulkSizeFields);
    updateBulkSizeFields();

    const actions = document.createElement('div');
    actions.className = 'visualization-item-editor-actions visualization-bulk-actions';
    const status = document.createElement('output');
    status.className = 'visualization-bulk-status';
    status.setAttribute('aria-live', 'polite');
    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.className = 'visualization-bulk-apply';
    applyButton.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i><span>すべての図に適用</span>';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'visualization-item-editor-reset';
    reset.innerHTML = '<i class="fas fa-undo" aria-hidden="true"></i><span>すべて初期値に戻す</span>';
    const clearFields = () => {
        titleInput.value = xLabelInput.value = yLabelInput.value = '';
        for (const row of axisRows) {
            row.mode.value = 'keep';
            row.minimumInput.value = row.maximumInput.value = '';
            row.minimumInput.disabled = row.maximumInput.disabled = true;
        }
        sizeEnabled.checked = false;
        sizeControls.ratioSelect.value = 'auto';
        sizeControls.widthInput.value = '100';
        sizeControls.heightInput.value = '420';
        sizeControls.ratioWidthInput.value = String(DEFAULT_CUSTOM_ASPECT_RATIO.width);
        sizeControls.ratioHeightInput.value = String(DEFAULT_CUSTOM_ASPECT_RATIO.height);
        updateBulkSizeFields();
        status.textContent = '';
    };
    reset.addEventListener('click', async () => {
        const figures = editableFigures(installation);
        reset.disabled = true;
        await Promise.all(figures.map(state => state.reset()));
        reset.disabled = false;
        clearFields();
        syncFigureToolbar(installation);
    });
    actions.append(reset, status, applyButton);
    editor.body.appendChild(actions);

    const controls = {
        titleInput,
        xLabelInput,
        yLabelInput,
        axisGroup,
        axisRows,
        sizeEnabled,
        sizeControls,
        clearFields,
        status,
        applyButton
    };
    applyButton.addEventListener('click', () => {
        applyVisualizationBulkSettings(installation, controls);
    });
    return { editor: editor.details, controls };
}

const FIGURE_TOGGLE_KEYS = {
    'show-axis-labels': ['xCheckbox', 'yCheckbox'],
    'show-graph-title': ['titleCheckbox'],
    'show-data-labels': ['dataLabelsCheckbox'],
    'show-legend': ['legendCheckbox'],
    'show-x-label': ['xCheckbox'],
    'show-y-label': ['yCheckbox']
};

function editableFigures(installation) {
    return [
        ...installation.plotStates,
        ...Array.from(installation.sizeStates).filter(state => state.kind === 'canvas')
    ].filter(state => state.target.isConnected);
}

function syncFigureToolbar(installation) {
    const controls = installation.bulkControls;
    if (!controls?.host.isConnected) return;
    const figures = editableFigures(installation);
    const { host, view, axisRows, scope } = controls;
    const multiple = figures.length > 1;
    host.hidden = !figures.length;
    scope.hidden = !multiple;
    if (!multiple) host.dataset.scope = 'all';
    const individual = host.dataset.scope === 'individual';
    for (const button of scope.children) {
        button.setAttribute('aria-pressed', String(button.dataset.figureScope === host.dataset.scope));
    }
    controls.quick.hidden = individual;
    installation.bulkEditor.hidden = individual || !multiple;
    for (const state of figures) {
        const compact = multiple && !individual;
        state.editor.classList.toggle('figure-shortcut', compact);
        state.editor.classList.toggle('figure-individual', individual);
    }
    for (const [id, keys] of Object.entries(FIGURE_TOGGLE_KEYS)) {
        const checkbox = host.querySelector('#' + id);
        const values = figures.flatMap(state => keys.map(key => state[key])).filter(Boolean);
        checkbox.parentElement.hidden = !values.length;
        checkbox.checked = !!values.length && values.every(input => input.checked);
        checkbox.indeterminate = !checkbox.checked && values.some(input => input.checked);
    }
    const hasAxes = figures.some(state => state.xCheckbox);
    controls.xLabelInput.parentElement.hidden = !hasAxes;
    controls.yLabelInput.parentElement.hidden = !hasAxes;
    for (const row of axisRows) {
        row.mode.parentElement.hidden = !figures.some(state => findAxisRangeRow(state, row.orientation));
    }
    controls.axisGroup.hidden = axisRows.every(row => row.mode.parentElement.hidden);
    const switchable = figures.filter(state => state.viewRegistration);
    view.field.hidden = !switchable.length;
    const views = switchable[0]?.viewRegistration.views || [];
    if (views !== controls.views && switchable.length) {
        controls.views = views;
        view.select.replaceChildren(new Option('図によって異なる', ''),
            ...views.map(item => new Option(item.label, item.key)));
        view.select.options[0].disabled = true;
    }
    const current = switchable[0]?.activeViewKey;
    view.select.value = switchable.every(state => state.activeViewKey === current) ? current || '' : '';
}

function setFigureScope(installation, scope) {
    const { host } = installation.bulkControls;
    if (host.dataset.scope === scope) return;
    host.dataset.scope = scope;
    if (scope === 'all') {
        for (const { editor } of editableFigures(installation)) editor.open = false;
        // A previous bulk edit must not overwrite newer per-figure changes.
        installation.bulkControls.clearFields();
    }
    syncFigureToolbar(installation);
}

function createFigureToolbar(host, installation) {
    const { editor, controls } = createVisualizationBulkEditor(installation);
    const header = document.createElement('div');
    header.className = 'figure-toolbar-header';
    header.innerHTML = '<strong><i class="fas fa-sliders-h" aria-hidden="true"></i> <span>図の表示設定</span></strong>';
    const scope = document.createElement('div');
    scope.className = 'figure-scope';
    scope.setAttribute('role', 'group');
    scope.setAttribute('aria-label', '編集する図');
    for (const [key, label] of [['all', '一括'], ['individual', '個別']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.figureScope = key;
        button.textContent = label;
        button.addEventListener('click', () => setFigureScope(installation, key));
        scope.append(button);
    }
    header.append(scope);
    const quick = host.querySelector('.figure-quick');
    addFigureToggle(quick, 'show-legend', '凡例を表示');
    addFigureToggle(controls.xLabelInput.parentElement, 'show-x-label', 'X軸ラベルを表示');
    addFigureToggle(controls.yLabelInput.parentElement, 'show-y-label', 'Y軸ラベルを表示');
    const view = appendVisualizationSelectField(quick, {
        key: 'bulk-chart-view', label: '表示形式', value: ''
    });
    quick.prepend(view.field);
    view.select.addEventListener('change', async () => {
        const key = view.select.value;
        view.select.disabled = true;
        try {
            await Promise.all(editableFigures(installation)
                .filter(state => state.viewControl && state.activeViewKey !== key)
                .map(state => switchPlotlyView(state, key)));
        } finally {
            view.select.disabled = false;
            syncFigureToolbar(installation);
        }
    });
    host.dataset.scope = 'all';
    host.prepend(header);
    host.append(editor);
    installation.bulkEditor = editor;
    installation.bulkControls = { ...controls, host, quick, scope, view };
}

function ensureVisualizationBulkEditor(target, installation) {
    if (!installation.sizeStates.size) {
        if (installation.bulkControls) installation.bulkControls.host.hidden = true;
        return;
    }
    let host = target.querySelector('[data-visualization-controls="true"]');
    if (!host) {
        const first = target.querySelector('[data-editor-kind="plotly"], [data-editor-kind="canvas"]');
        if (!first) return;
        const container = document.createElement('div');
        const anchor = first.closest('.tm-visual-grid, .tm-network-panel') || first;
        anchor.before(container);
        createVisualizationControls(container);
        host = container.firstElementChild;
    }
    if (installation.bulkControls?.host !== host) createFigureToolbar(host, installation);
    syncFigureToolbar(installation);
}

function appendVisualizationResetButton(body, onReset) {
    const actions = document.createElement('div');
    actions.className = 'visualization-item-editor-actions';
    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.className = 'visualization-item-editor-reset';
    resetButton.title = '初期表示に戻す';
    const icon = document.createElement('i');
    icon.className = 'fas fa-undo';
    icon.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = '初期値に戻す';
    resetButton.append(icon, text);
    resetButton.addEventListener('click', onReset);
    actions.appendChild(resetButton);
    body.appendChild(actions);
}

function insertVisualizationEditor(target, editor) {
    if (!target?.parentNode) return false;
    target.parentNode.insertBefore(editor, target);
    return true;
}

function bindIndividualEditor(editor, installation) {
    editor.addEventListener('toggle', () => {
        if (editor.open && editor.classList.contains('figure-shortcut')) {
            setFigureScope(installation, 'individual');
        }
    });
    editor.addEventListener('change', () => syncFigureToolbar(installation));
}

function getTypedAnnotation(layout, type) {
    return (layout?.annotations || []).find(annotation => annotation?._annotationType === type) || null;
}

function getRenderedPlotLabels(plot) {
    // Cell values and matrix headers are annotations too. Only typed annotations are axis or chart titles.
    return {
        title: plot.querySelector('.gtitle')?.textContent?.trim() || '',
        x: plot.querySelector('.xtitle')?.textContent?.trim() || '',
        y: plot.querySelector('.ytitle')?.textContent?.trim() || ''
    };
}

function setTypedAnnotation(annotations, type, template, text, visible) {
    const next = Array.isArray(annotations) ? annotations.map(annotation => ({ ...annotation })) : [];
    const index = next.findIndex(annotation => annotation?._annotationType === type);
    if (index >= 0) {
        next[index] = { ...next[index], ...(template || {}), text, visible };
    } else if (template) {
        next.push({ ...template, text, visible, _annotationType: type });
    }
    return next;
}

function getPlotlyAxisKeys(layout, orientation) {
    const pattern = new RegExp(`^${orientation}axis\\d*$`);
    return Object.keys(layout || {}).filter(key => pattern.test(key));
}

function formatPlotlyRangeNumber(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return '';
    if (numeric === 0) return '0';
    const absolute = Math.abs(numeric);
    if (absolute >= 1e7 || absolute < 1e-5) {
        return numeric.toExponential(6).replace(/\.?0+e/, 'e');
    }
    return String(Number(numeric.toPrecision(10)));
}

function rangeValueToDisplay(value, type) {
    if (type === 'date') return String(value ?? '');
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return '';
    const shown = type === 'log' ? 10 ** numeric : numeric;
    // 自動で決まった範囲は「114.9292091」のような長い数字になりやすいので、有効数字4桁で見せる
    return formatPlotlyRangeNumber(Number.isFinite(shown) && shown !== 0 ? Number(shown.toPrecision(4)) : shown);
}

function resolvePlotlyAxisRangeDescriptor(plot, capturedLayout, orientation) {
    const layout = plot.layout || {};
    const fullLayout = plot._fullLayout || {};
    const axisKeys = Array.from(new Set([
        ...getPlotlyAxisKeys(layout, orientation),
        ...getPlotlyAxisKeys(capturedLayout, orientation),
        ...getPlotlyAxisKeys(fullLayout, orientation)
    ])).filter(key => fullLayout[key] || layout[key] || capturedLayout?.[key]);
    if (axisKeys.length !== 1) return null;

    const key = axisKeys[0];
    const fullAxis = fullLayout[key] || {};
    const liveAxis = layout[key] || {};
    const capturedAxis = capturedLayout?.[key] || {};
    const type = fullAxis.type || liveAxis.type || capturedAxis.type || 'linear';
    if (!['linear', 'log', 'date'].includes(type)) return null;

    const title = getTitleText(liveAxis.title)
        || getTitleText(capturedAxis.title)
        || getTitleText(fullAxis.title);
    if (fullAxis.visible === false || (fullAxis.showticklabels === false && !title)) {
        return null;
    }

    const inputAxis = [liveAxis, capturedAxis].find(axis =>
        axis && (Array.isArray(axis.range) || axis.autorange !== undefined)
    ) || {};
    const autorange = inputAxis.autorange;
    const inputRange = Array.isArray(inputAxis.range) && inputAxis.range.length >= 2
        ? inputAxis.range.slice(0, 2)
        : null;
    const rangeIsActive = Boolean(
        inputRange
        && autorange !== true
        && autorange !== 'reversed'
    );
    const displayedRange = rangeIsActive
        ? inputRange
        : (Array.isArray(fullAxis.range) ? fullAxis.range.slice(0, 2) : null);
    if (!displayedRange || displayedRange.length < 2) return null;

    const reversed = autorange === 'reversed'
        || (
            type !== 'date'
            && Number(displayedRange[0]) > Number(displayedRange[1])
        );
    const orderedRange = reversed
        ? [displayedRange[1], displayedRange[0]]
        : displayedRange;
    const recommendedMaximum = orientation === 'y'
        ? Math.max(
            Number(layout._recommendedMaxY) || -Infinity,
            Number(capturedLayout?._recommendedMaxY) || -Infinity
        )
        : null;
    const managedAutoRange = (
        Number.isFinite(recommendedMaximum)
        && inputRange
        && type !== 'date'
    )
        ? inputRange.slice(0, 2)
        : null;

    return {
        key,
        label: `${orientation.toUpperCase()}軸`,
        type,
        inputType: type === 'date' ? 'text' : 'number',
        initialAuto: Boolean(managedAutoRange) || !rangeIsActive,
        initialDisplayRange: orderedRange.map(value => rangeValueToDisplay(value, type)),
        reversed,
        autoMode: managedAutoRange
            ? false
            : (autorange === 'reversed' ? 'reversed' : true),
        managedAutoRange,
        recommendedMaximum: Number.isFinite(recommendedMaximum)
            ? recommendedMaximum
            : null
    };
}

function setAxisRangeError(row, message = '') {
    row.error.textContent = message;
    row.error.hidden = !message;
    [row.minimumInput, row.maximumInput].forEach(input => {
        input.setCustomValidity(message);
        input.setAttribute('aria-invalid', String(Boolean(message)));
    });
}

function parseAxisRangeValue(value, type) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    if (type === 'date') {
        const timestamp = Date.parse(raw);
        return Number.isFinite(timestamp)
            ? { comparable: timestamp, plotValue: raw }
            : null;
    }

    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || (type === 'log' && numeric <= 0)) return null;
    return {
        comparable: numeric,
        plotValue: type === 'log' ? Math.log10(numeric) : numeric
    };
}

function appendPlotlyAxisRangeUpdates(update, controls, comparison) {
    if (!controls) return;

    controls.rows.forEach(row => {
        const { descriptor } = row;
        const key = descriptor.key;
        row.minimumInput.disabled = row.autoCheckbox.checked;
        row.maximumInput.disabled = row.autoCheckbox.checked;

        const brackets = key === 'yaxis' && comparison;
        if (brackets) {
            const { space, height, minimum } = brackets;
            const maximum = space.maximumFor(minimum, height);
            descriptor.managedAutoRange = [minimum, maximum];
            descriptor.recommendedMaximum = maximum;
            descriptor.autoMode = false;
            if (row.autoCheckbox.checked) {
                row.minimumInput.value = formatPlotlyRangeNumber(minimum);
                row.maximumInput.value = formatPlotlyRangeNumber(maximum);
            }
            // A new size or view can invalidate the previous limits. Keep the
            // whole comparison visible while the user edits an invalid range.
            update['yaxis.range'] = descriptor.managedAutoRange.slice();
            update['yaxis.autorange'] = false;
        }
        if (row.autoCheckbox.checked) {
            setAxisRangeError(row);
            update[`${key}.range`] = descriptor.managedAutoRange
                ? descriptor.managedAutoRange.slice()
                : null;
            update[`${key}.autorange`] = descriptor.autoMode;
            return;
        }

        const minimum = parseAxisRangeValue(row.minimumInput.value, descriptor.type);
        const maximum = parseAxisRangeValue(row.maximumInput.value, descriptor.type);
        if (!minimum || !maximum) {
            setAxisRangeError(
                row,
                descriptor.type === 'date'
                    ? '最小値と最大値を日付として入力してください。'
                    : '最小値と最大値を数値で入力してください。'
            );
            return;
        }
        if (minimum.comparable >= maximum.comparable) {
            setAxisRangeError(row, '最大値は最小値より大きくしてください。');
            return;
        }
        if (brackets && minimum.comparable >= brackets.space.anchor) {
            setAxisRangeError(row, getLocale() === 'en'
                ? 'Lower the minimum so the compared groups are visible.'
                : '比較する群が見えるように、最小値を下げてください。');
            return;
        }
        const required = brackets
            ? brackets.space.maximumFor(minimum.comparable, brackets.height)
            : descriptor.recommendedMaximum;
        if (
            required !== null
            && descriptor.type !== 'date'
            && maximum.comparable < required
        ) {
            const limit = formatPlotlyRangeNumber(required);
            setAxisRangeError(
                row,
                getLocale() === 'en'
                    ? `Set the maximum to at least ${limit} to fit the comparison brackets and symbols.`
                    : `ブラケットと注釈を表示するため、最大値は${limit}以上にしてください。`
            );
            return;
        }

        setAxisRangeError(row);
        update[`${key}.autorange`] = false;
        update[`${key}.range`] = descriptor.reversed
            ? [maximum.plotValue, minimum.plotValue]
            : [minimum.plotValue, maximum.plotValue];
    });
}

function bindVisualizationAxisRangeControls(controls, apply) {
    if (!controls) return;
    let timer = null;
    const scheduleApply = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(apply, 100);
    };

    controls.rows.forEach(row => {
        row.autoCheckbox.addEventListener('change', () => {
            row.minimumInput.disabled = row.autoCheckbox.checked;
            row.maximumInput.disabled = row.autoCheckbox.checked;
            apply();
        });
        [row.minimumInput, row.maximumInput].forEach(input => {
            input.addEventListener('input', scheduleApply);
            input.addEventListener('change', apply);
        });
    });
}

function resetVisualizationAxisRangeControls(controls) {
    if (!controls) return;
    controls.rows.forEach(row => {
        row.autoCheckbox.checked = row.descriptor.initialAuto;
        row.minimumInput.value = row.descriptor.initialDisplayRange[0];
        row.maximumInput.value = row.descriptor.initialDisplayRange[1];
        row.minimumInput.disabled = row.descriptor.initialAuto;
        row.maximumInput.disabled = row.descriptor.initialAuto;
        setAxisRangeError(row);
    });
}

function mergePlotlyLayoutUpdate(layout, update) {
    const next = { ...(layout || {}) };
    if (Object.prototype.hasOwnProperty.call(update, 'title.text')) {
        next.title = typeof next.title === 'object' && next.title !== null
            ? { ...next.title, text: update['title.text'] }
            : { text: update['title.text'] };
    }
    if (Object.prototype.hasOwnProperty.call(update, 'xaxis.title.text')) {
        const xaxis = { ...(next.xaxis || {}) };
        xaxis.title = typeof xaxis.title === 'object' && xaxis.title !== null
            ? { ...xaxis.title, text: update['xaxis.title.text'] }
            : { text: update['xaxis.title.text'] };
        next.xaxis = xaxis;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'yaxis.title.text')) {
        const yaxis = { ...(next.yaxis || {}) };
        yaxis.title = typeof yaxis.title === 'object' && yaxis.title !== null
            ? { ...yaxis.title, text: update['yaxis.title.text'] }
            : { text: update['yaxis.title.text'] };
        next.yaxis = yaxis;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'annotations')) {
        next.annotations = update.annotations;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'showlegend')) {
        next.showlegend = update.showlegend;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'height')) {
        next.height = update.height;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'width')) {
        next.width = update.width;
    }
    if (Object.prototype.hasOwnProperty.call(update, 'margin.b')) {
        next.margin = { ...(next.margin || {}), b: update['margin.b'] };
    }
    Object.entries(update).forEach(([path, value]) => {
        const match = path.match(/^([xy]axis\d*)\.(range|autorange)$/);
        if (!match) return;
        const [, axisKey, property] = match;
        next[axisKey] = { ...(next[axisKey] || {}), [property]: value };
    });
    return next;
}

function updatePlotlyExportDimensions(state, dimensions) {
    const targets = [
        state.plotSpec?.config,
        capturedPlotSpecs.get(state.target)?.config,
        state.target?._context
    ].filter(Boolean);
    targets.forEach(config => {
        const current = config.toImageButtonOptions || {};
        config.toImageButtonOptions = {
            ...current,
            width: dimensions.width,
            height: dimensions.height
        };
    });
}

function resizePlotlyTarget(plot) {
    window.requestAnimationFrame(() => {
        try {
            const result = window.Plotly?.Plots?.resize?.(plot);
            if (result?.catch) {
                result.catch(error => console.warn('図の大きさを更新できませんでした。', error));
            }
        } catch (error) {
            console.warn('図の大きさを更新できませんでした。', error);
        }
    });
}

let titleMeasureContext;

function wrapVisualizationTitle(text, figureWidth, font = {}) {
    return wrapChartText(text, Math.max(80, figureWidth - 44), font);
}

export function wrapChartText(text, available, font = {}) {
    const ctx = titleMeasureContext ??= document.createElement('canvas').getContext('2d');
    const size = Number(font.size) || 16;
    ctx.font = `bold ${size}px ${font.family || CHART_FONT_FAMILY}`;
    const lines = [];
    for (const source of String(text ?? '').replace(/<br\s*\/?>/gi, '\n').split('\n')) {
        let line = '';
        // Keep English words, decimals and closing punctuation together where possible.
        const parts = source.match(/[a-zA-Z0-9_.-]+%?|[一-龯々]+|[^\s]|\s+/gu) || [];
        for (const part of parts) {
            const pieces = ctx.measureText(part).width > available ? Array.from(part) : [part];
            for (const piece of pieces) {
                if (line && ctx.measureText(line + piece).width > available && !/^[）)、。％%」】]/u.test(piece)) {
                    lines.push(line.trimEnd());
                    line = '';
                }
                if (line || piece.trim()) line += piece;
            }
        }
        lines.push(line.trimEnd());
    }
    return lines.join('<br>');
}

// 図の下のタイトルは、グラフ部分の下端から最低この距離（px）だけ離す。
// 目盛りの数字と横軸ラベル（下端から約60px）の下に来るようにするため。
const BOTTOM_TITLE_MIN_OFFSET = 70;

function positionBottomTitleAnnotations(annotations, dimensions, layout, bottomMargin) {
    const margins = layout?.margin || {};
    const left = Math.max(Number(margins.l) || 0, 0);
    const right = Math.max(Number(margins.r) || 0, 0);
    const top = Math.max(Number(margins.t) || 0, 0);
    const bottom = Math.max(Number(bottomMargin ?? margins.b) || 0, 0);
    const paperWidth = Math.max(dimensions.width - left - right, 1);
    const paperHeight = Math.max(dimensions.height - top - bottom, 1);
    const figureCenterInPaper = (dimensions.width / 2 - left) / paperWidth;
    const titleWidth = Math.max(dimensions.width - 32, 80);

    return annotations.map(annotation => {
        if (annotation?._annotationType !== 'bottomTitle') return annotation;
        const positioned = { ...annotation, x: figureCenterInPaper, width: titleWidth, align: 'center' };
        // 元の位置（グラフ部分の高さに対する割合）は、縦幅が小さいと横軸ラベルに重なるため、
        // 割合で決まる距離と最低距離の大きいほうで置き直す
        const baseY = Number(annotation._baseY ?? annotation.y);
        if (annotation.yref === 'paper' && Number.isFinite(baseY) && baseY < 0) {
            const lines = String(annotation.text || '').split('<br>').length;
            const titleHeight = Math.ceil((annotation.font?.size || 16) * 1.25 * lines);
            const offset = Math.max(BOTTOM_TITLE_MIN_OFFSET,
                Math.min(bottom - titleHeight - 12, Math.round(-baseY * paperHeight)));
            positioned._baseY = baseY;
            positioned.y = 0;
            positioned.yanchor = 'top';
            positioned.yshift = -offset;
        }
        return positioned;
    });
}

function formatAccessibleNumber(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return String(value ?? '');
    return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'ja-JP', {
        maximumFractionDigits: 3
    }).format(numeric);
}

function describePlotTrace(trace, index) {
    const english = getLocale() === 'en';
    const name = toEditableLabel(trace?.name)
        || (english ? `Series ${index + 1}` : `系列${index + 1}`);
    const xValues = Array.isArray(trace?.x) ? trace.x : [];
    const yValues = Array.isArray(trace?.y) ? trace.y : [];
    const zValues = Array.isArray(trace?.z) ? trace.z.flat(Infinity) : [];
    const numericValues = [...yValues, ...zValues, ...(yValues.length === 0 ? xValues : [])]
        .map(Number)
        .filter(Number.isFinite);
    const parts = [name];

    if (numericValues.length > 0) {
        const minimum = Math.min(...numericValues);
        const maximum = Math.max(...numericValues);
        parts.push(english
            ? `${numericValues.length} values, range ${formatAccessibleNumber(minimum)} to ${formatAccessibleNumber(maximum)}`
            : `${numericValues.length}個の値、範囲は${formatAccessibleNumber(minimum)}から${formatAccessibleNumber(maximum)}`);
    }

    if (trace?.type === 'bar' && xValues.length === yValues.length && xValues.length <= 12) {
        const pairs = xValues.map((x, valueIndex) => (
            `${toEditableLabel(x)}: ${formatAccessibleNumber(yValues[valueIndex])}`
        ));
        parts.push(pairs.join(english ? ', ' : '、'));
    }
    return parts.join(english ? '; ' : '。');
}

function getPlotTypeLabel(data) {
    const english = getLocale() === 'en';
    const labels = {
        bar: english ? 'bar chart' : '棒グラフ',
        box: english ? 'box plot' : '箱ひげ図',
        heatmap: english ? 'heatmap' : 'ヒートマップ',
        histogram: english ? 'histogram' : 'ヒストグラム',
        scatter: english ? 'scatter or line chart' : '散布図または折れ線グラフ',
        pie: english ? 'pie chart' : '円グラフ'
    };
    const types = [...new Set((data || []).map(trace => labels[trace?.type || 'scatter']).filter(Boolean))];
    return types.join(english ? ' and ' : '・') || (english ? 'chart' : 'グラフ');
}

function updatePlotAccessibility(state) {
    const plot = state?.target;
    const accessibleTitle = state?.accessibilityTitle;
    const description = state?.accessibilityDescription;
    if (!plot || !accessibleTitle || !description) return;
    const english = getLocale() === 'en';
    const data = Array.isArray(plot.data) ? plot.data : (state.plotSpec?.data || []);
    const title = state.titleInput.value.trim() || (english ? 'Chart' : 'グラフ');
    const typeLabel = getPlotTypeLabel(data);
    const axisParts = [];
    if (state.xInput.value.trim()) {
        axisParts.push(english ? `X-axis: ${state.xInput.value.trim()}` : `X軸: ${state.xInput.value.trim()}`);
    }
    if (state.yInput.value.trim()) {
        axisParts.push(english ? `Y-axis: ${state.yInput.value.trim()}` : `Y軸: ${state.yInput.value.trim()}`);
    }
    const traceDescriptions = data.slice(0, 12).map(describePlotTrace);
    if (data.length > 12) {
        traceDescriptions.push(english
            ? `${data.length - 12} additional series are omitted from this short description.`
            : `残り${data.length - 12}系列は短い説明では省略しています。`);
    }

    accessibleTitle.textContent = english
        ? `${title}, interactive ${typeLabel}`
        : `${title}（操作可能な${typeLabel}）`;
    description.textContent = [
        english ? `${title}. ${typeLabel}.` : `${title}。${typeLabel}。`,
        axisParts.join(english ? '. ' : '。'),
        traceDescriptions.join(english ? '. ' : '。')
    ].filter(Boolean).join(' ');
    plot.setAttribute('role', 'figure');
    plot.removeAttribute('aria-label');
    plot.setAttribute('aria-labelledby', accessibleTitle.id);
    plot.setAttribute('aria-describedby', description.id);
    const svg = plot.querySelector('.main-svg');
    if (svg) {
        svg.removeAttribute('aria-hidden');
        svg.setAttribute('role', 'img');
        svg.removeAttribute('aria-label');
        svg.setAttribute('aria-labelledby', accessibleTitle.id);
        svg.setAttribute('aria-describedby', description.id);
    }
}

function capturePlotlyDataLabelSnapshots(traces) {
    return (Array.isArray(traces) ? traces : []).map((trace, index) => ({
        index,
        type: trace?.type || 'scatter',
        mode: trace?.mode,
        text: trace?.text,
        textposition: trace?.textposition,
        texttemplate: trace?.texttemplate
    }));
}

function buildBoxMedianDataLabelAnnotations(plot, width) {
    const list = [];
    // Plotly already calculated both the median and the category offset for each visible box.
    // Reading those values keeps labels aligned with grouped boxes even when a cell is empty.
    for (const series of plot.calcdata || []) {
        const trace = series[0]?.trace;
        if (trace?.type !== 'box' || trace.visible !== true || trace.orientation === 'h') continue;
        const offset = series[0].t?.bPos ?? 0;
        const dense = width < 500 || plot._fullLayout?.boxmode === 'group';
        for (const { pos, med } of series) {
            if (!Number.isFinite(pos) || !Number.isFinite(med)) continue;
            const value = Number(med.toFixed(2));
            list.push({
                x: pos + offset, y: med, xref: trace.xaxis, yref: trace.yaxis,
                text: dense ? String(value) : `Mdn=${value}`,
                hovertext: (getLocale() === 'en' ? 'Median: ' : '中央値: ') + value,
                showarrow: false, yshift: 10,
                font: { size: dense ? 10 : 11, color: '#17202c', family: CHART_FONT_FAMILY },
                bgcolor: 'rgba(255, 255, 255, 0.9)',
                borderpad: 1,
                meta: { easyStatDataLabel: true }
            });
        }
    }
    return list;
}

function applyPlotlyTraceDataLabels(plot, snapshots, visible) {
    if (!plot?.data || !Array.isArray(snapshots) || !window.Plotly?.restyle) return;
    snapshots.forEach(snap => {
        const trace = plot.data[snap.index];
        if (!trace) return;
        const type = snap.type;
        if (type === 'heatmap') {
            if (snap.texttemplate !== undefined || snap.text !== undefined) {
                window.Plotly.restyle(plot, {
                    texttemplate: visible ? (snap.texttemplate ?? '%{text}') : ''
                }, [snap.index]);
            }
            return;
        }
        if (type === 'histogram' && plot.layout.annotations?.some(item => item._annotationType === 'matrixX')) return;
        if (type === 'bar' || type === 'pie' || type === 'histogram') {
            if (type === 'pie' || snap.text !== undefined || snap.texttemplate !== undefined || snap.textposition !== undefined) {
                window.Plotly.restyle(plot, {
                    textposition: visible ? (snap.textposition === 'none' ? 'auto' : snap.textposition ?? 'auto') : 'none'
                }, [snap.index]);
            } else {
                const hasErrorBars = trace.error_y?.visible !== false && Array.isArray(trace.error_y?.array);
                const value = trace.orientation === 'h' ? 'x' : 'y';
                window.Plotly.restyle(plot, {
                    texttemplate: visible ? (hasErrorBars ? '%{y:.3~g}' : '%{' + value + ':.4~g}') : '',
                    textposition: visible ? (hasErrorBars ? 'inside' : 'auto') : 'none',
                    ...(hasErrorBars ? { insidetextanchor: 'middle', textangle: 0, 'textfont.size': 11 } : {})
                }, [snap.index]);
            }
            return;
        }
        if (type === 'scatter' && typeof snap.mode === 'string' && snap.mode.includes('text')) {
            // Text-only cells (e.g. a correlation coefficient) have no observation to plot.
            const hiddenMode = snap.mode.split('+').filter(part => part !== 'text').join('+') || 'none';
            window.Plotly.restyle(plot, {
                mode: visible ? snap.mode : hiddenMode
            }, [snap.index]);
        }
    });
}

function updateComparisonHeightNote(state) {
    if (!state.heightNote || state.heightNote.hidden) return;
    const height = state.target.dataset.visualHeight;
    state.heightNote.textContent = getLocale() === 'en'
        ? `Height adjusted to ${height} px to keep comparison symbols separate.`
        : `比較線と記号が重ならないように、高さを${height}pxに調整しました。`;
}

function fitComparisonSpace(state, dimensions, update, annotations, extraMargin) {
    const space = comparisonSpace(annotations);
    if (state.heightNote) state.heightNote.hidden = true;
    if (!space) return null;
    const margins = state.originalMargins;
    const marginHeight = (update['margin.t'] ?? margins.t) + (update['margin.b'] ?? margins.b) + extraMargin;
    const requested = dimensions.height;
    dimensions.height = Math.max(requested, marginHeight + space.minimumHeight);
    if (!state.heightNote) {
        state.heightNote = document.createElement('small');
        state.heightNote.setAttribute('role', 'status');
        state.sizeControls.heightInput.closest('fieldset').append(state.heightNote);
    }
    state.heightNote.hidden = dimensions.height === requested;
    return {
        space,
        minimum: state.target.layout._recommendedMinY,
        height: dimensions.height - marginHeight
    };
}

function comparisonVisibility(plot, annotations, visible) {
    return {
        annotations: annotations.map(a => a?._annotationType === 'bracket' ? { ...a, visible } : a),
        shapes: (plot.layout.shapes || []).map(s => s._comparisonBracket ? { ...s, visible } : s)
    };
}

// Modebar and drag zoom bypass the figure editor. Do not leave a symbol on
// screen when its endpoints or the other comparisons have been cropped away.
function handleComparisonZoom(state, change) {
    const plot = state.target;
    if (change.shapes || !Object.keys(change).some(key => /^[xy]axis\.(range|autorange)/.test(key))) return;
    const labels = plot.layout.annotations || [];
    const space = comparisonSpace(labels);
    if (!space || plot.data.some(trace => trace.visible === 'legendonly')) return;
    if (change['yaxis.autorange'] || change['xaxis.autorange']) {
        applyPlotEditorState(state);
        return;
    }
    const { xaxis, yaxis } = plot._fullLayout;
    const [left, right] = xaxis.range;
    const [low, high] = yaxis.range;
    const visible = low < space.anchor && high >= space.maximumFor(low, yaxis._length)
        && plot.layout.shapes.every(s => !s._comparisonBracket || (s.x0 > left && s.x1 < right));
    if (visible === (getTypedAnnotation(plot.layout, 'bracket').visible !== false)) return;
    window.Plotly.relayout(plot, comparisonVisibility(plot, labels, visible));
}

function applyPlotEditorState(state, extraMargin = 0) {
    const plot = state.target;
    if (!plot?.isConnected || !window.Plotly) return;

    const update = {};
    const dimensions = resolveVisualizationDimensions(
        plot,
        state.sizeControls,
        state.sizeDefaults
    );
    let annotations = Array.isArray(plot.layout?.annotations)
        ? plot.layout.annotations
        : (Array.isArray(state.plotSpec?.layout?.annotations)
            ? state.plotSpec.layout.annotations
            : []);
    let annotationsChanged = false;
    if (annotations.some(ann => ann?._annotationType === 'bracket')) {
        // Hiding a series shifts grouped bars and boxes. Full-set comparisons no longer align.
        const visible = !plot.data.some(trace => trace.visible === 'legendonly');
        const comparison = comparisonVisibility(plot, annotations, visible);
        annotations = comparison.annotations;
        update.shapes = comparison.shapes;
        update['xaxis.autorange'] = true;
        annotationsChanged = true;
    }
    const compact = dimensions.width < 500;
    const margins = { ...state.originalMargins };
    if (state.ySource === 'annotation') {
        if (compact) {
            margins.l = 72;
            margins.r = Math.min(margins.r, 22);
        }
        update['margin.l'] = margins.l;
        update['margin.r'] = margins.r;
    }
    if (state.legendCheckbox && state.titleSource === 'annotation' && !state.originalLegend.orientation) {
        const moveLegend = compact && state.legendCheckbox.checked;
        if (moveLegend || state.movedLegend) {
            update.legend = moveLegend ? {
                ...state.originalLegend,
                orientation: 'h', x: 0.5, xanchor: 'center', y: 1.02, yanchor: 'bottom',
                font: { ...state.originalLegend.font, size: 11 }
            } : { ...state.originalLegend };
            state.movedLegend = moveLegend;
        }
    }

    if (state.titleSource === 'annotation') {
        const displayTitle = wrapVisualizationTitle(
            state.titleInput.value,
            dimensions.width,
            state.titleAnnotation?.font
        );
        annotations = setTypedAnnotation(
            annotations,
            'bottomTitle',
            state.titleAnnotation,
            displayTitle,
            state.titleCheckbox.checked
        );
        const titleLineCount = Math.max(displayTitle.split('<br>').length, 1);
        update['margin.b'] = state.titleCheckbox.checked
            ? Math.max(
                state.defaultBottomMargin,
                120,
                96 + titleLineCount * 20,
                Math.round(dimensions.height * 0.22)
            )
            : state.defaultBottomMargin;
        annotationsChanged = true;
    } else {
        const font = plot._fullLayout?.title?.font;
        const text = state.titleCheckbox.checked
            ? wrapVisualizationTitle(state.titleInput.value, dimensions.width, font) : '';
        update['title.text'] = text;
        if (state.topTitlePadding != null) {
            // Plotly anchors the first line to the plotting frame, not the last line.
            const lines = text.split('<br>').length;
            const fontSize = font?.size || 16;
            const pad = state.topTitlePadding + Math.ceil((lines - 1) * fontSize * 1.3);
            update['title.pad.b'] = pad;
            update['title.automargin'] = lines === 1;
            update['margin.t'] = lines > 1 ? Math.max(margins.t, pad + fontSize + 10) : margins.t;
        }
    }

    update['xaxis.title.text'] = state.xCheckbox.checked ? state.xInput.value : '';

    if (state.ySource === 'annotation') {
        annotations = setTypedAnnotation(
            annotations,
            'tategaki',
            { ...state.yAnnotation, x: 0, xshift: -Math.round(margins.l * 0.6) },
            Array.from(state.yInput.value).join('<br>'),
            state.yCheckbox.checked
        );
        annotationsChanged = true;
        update['yaxis.title.text'] = '';
    } else {
        update['yaxis.title.text'] = state.yCheckbox.checked ? state.yInput.value : '';
    }

    if (annotations.some(ann => ann?._annotationType === 'matrixX' || ann?._annotationType === 'matrixY')) {
        annotations = annotations.map(ann => {
            if (ann?._annotationType === 'matrixX') return { ...ann, visible: state.xCheckbox.checked };
            if (ann?._annotationType === 'matrixY') return { ...ann, visible: state.yCheckbox.checked };
            return ann;
        });
        annotationsChanged = true;
    }
    if (state.legendCheckbox) {
        update.showlegend = state.legendCheckbox.checked;
    }
    if (state.dataLabelsCheckbox) {
        const showLabels = state.dataLabelsCheckbox.checked;
        const hasBoxTrace = Array.isArray(plot.data) && plot.data.some(trace => trace?.type === 'box');
        if (hasBoxTrace) {
            const kept = annotations.filter(ann => !ann?.meta?.easyStatDataLabel);
            annotations = showLabels
                ? [...kept, ...buildBoxMedianDataLabelAnnotations(plot, dimensions.width)]
                : kept;
            annotationsChanged = true;
        }
        applyPlotlyTraceDataLabels(plot, state.dataLabelSnapshots, showLabels);
    }
    const comparison = fitComparisonSpace(state, dimensions, update, annotations, extraMargin);
    if (state.titleSource === 'annotation') {
        annotations = positionBottomTitleAnnotations(annotations, dimensions, { margin: margins }, update['margin.b']);
    }
    applyVisualizationBox(plot, dimensions);
    updateComparisonHeightNote(state);
    update.width = dimensions.width;
    update.height = dimensions.height;
    updatePlotlyExportDimensions(state, dimensions);
    updatePlotAccessibility(state);
    appendPlotlyAxisRangeUpdates(update, state.axisRangeControls, comparison);
    if (comparison) {
        plot.layout._recommendedMaxY = comparison.space.maximumFor(comparison.minimum, comparison.height);
    }
    if (annotationsChanged) update.annotations = annotations;

    try {
        if (plot.data && plot._fullLayout) {
            const relayoutResult = window.Plotly.relayout(plot, update);
            if (relayoutResult?.catch) {
                relayoutResult.catch(error => console.warn('図の表示設定を更新できませんでした。', error));
            }
            if (relayoutResult?.then) {
                relayoutResult.then(
                    () => {
                        // Plotly can reserve more room for wrapped legends or tick labels.
                        const actual = plot._fullLayout?._size?.h;
                        if (comparison && !extraMargin && actual && actual < comparison.height - 1) {
                            applyPlotEditorState(state, Math.ceil(comparison.height - actual));
                        } else {
                            resizePlotlyTarget(plot);
                        }
                    },
                    () => {}
                );
            } else {
                resizePlotlyTarget(plot);
            }
            return;
        }

        const spec = state.plotSpec || capturedPlotSpecs.get(plot) || plot.__easyStatPlotSpec;
        if (!spec) return;
        const nextLayout = mergePlotlyLayoutUpdate(spec.layout, update);
        state.plotSpec = { ...spec, layout: nextLayout };
        plot.__easyStatPlotSpec = state.plotSpec;
        capturedPlotSpecs.set(plot, state.plotSpec);
        state.isEditorRedraw = true;
        let redrawResult;
        try {
            redrawResult = window.Plotly.newPlot(
                plot,
                state.plotSpec.data,
                nextLayout,
                state.plotSpec.config
            );
        } catch (error) {
            state.isEditorRedraw = false;
            throw error;
        }
        if (redrawResult?.then) {
            redrawResult.then(
                () => {
                    state.isEditorRedraw = false;
                    resizePlotlyTarget(plot);
                },
                error => {
                    state.isEditorRedraw = false;
                    console.warn('図の表示設定を更新できませんでした。', error);
                }
            );
        } else {
            state.isEditorRedraw = false;
            resizePlotlyTarget(plot);
        }
    } catch (error) {
        console.warn('図の表示設定を更新できませんでした。', error);
    }
}

function synchronizePlotlyAxisRangeDescriptors(state) {
    if (!state.axisRangeControls) return;
    const capturedLayout = state.plotSpec?.layout || {};

    state.axisRangeControls.rows.forEach(row => {
        const orientation = String(row.descriptor?.key || '').startsWith('x') ? 'x' : 'y';
        const nextDescriptor = resolvePlotlyAxisRangeDescriptor(
            state.target,
            capturedLayout,
            orientation
        );
        if (!nextDescriptor) return;

        const wasAuto = row.autoCheckbox.checked;
        row.descriptor = nextDescriptor;
        row.minimumInput.type = nextDescriptor.inputType;
        row.maximumInput.type = nextDescriptor.inputType;
        if (wasAuto) {
            row.autoCheckbox.checked = true;
            row.minimumInput.value = nextDescriptor.initialDisplayRange[0];
            row.maximumInput.value = nextDescriptor.initialDisplayRange[1];
            row.minimumInput.disabled = true;
            row.maximumInput.disabled = true;
            setAxisRangeError(row);
        }
    });
}

function updateViewDefaultLabel(input, previousValue, nextValue) {
    if (input.value === previousValue) input.value = nextValue;
}

async function switchPlotlyView(state, requestedKey) {
    const registration = state.viewRegistration;
    const nextView = registration?.views.find(view => view.key === requestedKey);
    if (!nextView || !state.target?.isConnected || !window.Plotly) return;

    const previousKey = state.activeViewKey || registration.defaultView;
    const previousLabels = state.currentViewLabels || state.defaults;
    const nextLabels = nextView.labels || {};
    updateViewDefaultLabel(state.titleInput, previousLabels.title || '', nextLabels.title || '');
    updateViewDefaultLabel(state.xInput, previousLabels.x || '', nextLabels.x || '');
    updateViewDefaultLabel(state.yInput, previousLabels.y || '', nextLabels.y || '');

    state.defaults.title = nextLabels.title || '';
    state.defaults.x = nextLabels.x || '';
    state.defaults.y = nextLabels.y || '';
    state.currentViewLabels = { ...nextLabels };
    state.activeViewKey = nextView.key;
    state.viewControl.select.value = nextView.key;
    state.viewControl.select.disabled = true;

    const data = clonePlotlyViewValue(nextView.data);
    const layout = ensurePlotlyAnnotationSpace(clonePlotlyViewValue(nextView.layout));
    const config = clonePlotlyViewValue(nextView.config);
    const nextSpec = { data, layout, config };

    const nextBottomTitle = getTypedAnnotation(layout, 'bottomTitle');
    const nextVerticalTitle = getTypedAnnotation(layout, 'tategaki');
    const nextLayoutTitle = getTitleText(layout.title);
    const nextYAxisTitle = getTitleText(layout.yaxis?.title);
    state.titleSource = nextLayoutTitle
        ? 'layout'
        : (nextBottomTitle ? 'annotation' : state.titleSource);
    state.ySource = nextYAxisTitle
        ? 'axis'
        : (nextVerticalTitle ? 'annotation' : state.ySource);
    state.titleAnnotation = nextBottomTitle ? { ...nextBottomTitle } : state.titleAnnotation;
    state.yAnnotation = nextVerticalTitle ? { ...nextVerticalTitle } : state.yAnnotation;
    state.defaultBottomMargin = Number(layout.margin?.b) || state.defaultBottomMargin;
    state.plotSpec = nextSpec;
    state.target.__easyStatPlotSpec = nextSpec;
    capturedPlotSpecs.set(state.target, nextSpec);
    state.isEditorRedraw = true;

    try {
        await window.Plotly.react(state.target, data, layout, config);
        state.target.dataset.visualizationView = nextView.key;
        state.dataLabelSnapshots = capturePlotlyDataLabelSnapshots(state.target.data);
        state.originalMargins = { ...state.target._fullLayout.margin };
        state.topTitlePadding = getTopTitlePadding(layout.title);
        state.originalLegend = { ...layout.legend };
        state.movedLegend = false;
        synchronizePlotlyAxisRangeDescriptors(state);
        state.isEditorRedraw = false;
        applyPlotEditorState(state);
    } catch (error) {
        state.activeViewKey = previousKey;
        state.viewControl.select.value = previousKey;
        state.isEditorRedraw = false;
        console.warn('グラフの表示形式を切り替えられませんでした。', error);
    } finally {
        state.viewControl.select.disabled = false;
    }
}

function attachPlotlyViewControls(state, registration) {
    if (!state?.editor || !registration) return;
    state.viewControl?.field?.remove();

    const fields = state.editor.querySelector('.visualization-item-editor-fields');
    if (!fields) return;
    const activeViewKey = registration.views.some(view =>
        view.key === state.target.dataset.visualizationView
    )
        ? state.target.dataset.visualizationView
        : registration.defaultView;
    const control = appendVisualizationSelectField(fields, {
        key: 'chart-view',
        label: '表示形式',
        value: activeViewKey,
        options: registration.views.map(view => ({
            value: view.key,
            label: view.label
        }))
    });
    fields.prepend(control.field);

    state.viewRegistration = registration;
    state.viewControl = control;
    state.activeViewKey = activeViewKey;
    state.currentViewLabels = {
        ...(registration.views.find(view => view.key === activeViewKey)?.labels || {})
    };
    control.select.addEventListener('change', () => {
        void switchPlotlyView(state, control.select.value);
    });
}

function resolveCompactCategoryPlotWidth(traces) {
    if (!Array.isArray(traces) || traces.length === 0) return null;
    const categoricalTypes = new Set(['bar', 'box', 'violin']);
    const allCategorical = traces.every(trace => {
        const type = trace?.type || 'scatter';
        if (!categoricalTypes.has(type)) return false;
        if (trace?.orientation === 'h') return false;
        return true;
    });
    if (!allCategorical) return null;

    const categoryValues = new Set();
    traces.forEach((trace, idx) => {
        if (Array.isArray(trace.x) && trace.x.length > 0) {
            trace.x.forEach(val => categoryValues.add(String(val)));
        } else {
            categoryValues.add(String(trace.name ?? idx));
        }
    });
    const count = categoryValues.size;
    if (count >= 1 && count <= 2) return 640;
    if (count === 3) return 760;
    return null;
}

function applyCompactCategoryPlotWidthIfNeeded(plot) {
    if (!plot || plot.style.width) return;
    const compactWidth = resolveCompactCategoryPlotWidth(plot.data);
    if (!compactWidth) return;
    const availableWidth = getVisualizationParentWidth(plot);
    if (availableWidth <= compactWidth + 40) return;

    plot.style.width = `${compactWidth}px`;
    plot.style.maxWidth = '100%';
    plot.style.margin = '0 auto';
    if (window.Plotly?.relayout && plot._fullLayout) {
        const update = { width: compactWidth };
        if (plot.data.length === 1 && plot.data[0].type === 'bar') update.bargap = 0.35;
        if (plot.data.some(trace => trace?.type === 'box')) update.boxgap = 0.25;
        const result = window.Plotly.relayout(plot, update);
        if (result?.catch) result.catch(() => {});
    }
}

function getTopTitlePadding(title) {
    return title?.yref === 'paper' && title.yanchor === 'bottom' && title.automargin
        ? title.pad?.b ?? 14 : null;
}

function enhancePlotlyFigure(plot, root, installation) {
    if (!plot || plot.dataset.visualizationEditorAttached) return true;
    if (!plot.querySelector('.main-svg')) return false;
    const readyAt = Number(plot.dataset.visualizationEditorReadyAt || 0);
    if (!readyAt) {
        plot.dataset.visualizationEditorReadyAt = String(Date.now());
        return false;
    }
    if (Date.now() - readyAt < 500) return false;
    delete plot.dataset.visualizationEditorReadyAt;
    plot.dataset.visualizationEditorAttached = 'plotly';

    const layout = plot.layout || {};
    const fullLayout = plot._fullLayout || {};
    const capturedSpec = capturedPlotSpecs.get(plot) || plot.__easyStatPlotSpec || null;
    plot.dataset.visualizationSpecCaptured = String(Boolean(capturedSpec));
    const capturedLayout = capturedSpec?.layout || {};
    const renderedLabels = getRenderedPlotLabels(plot);
    const bottomTitle = getTypedAnnotation(layout, 'bottomTitle')
        || getTypedAnnotation(capturedLayout, 'bottomTitle')
        || getTypedAnnotation(fullLayout, 'bottomTitle');
    const verticalTitle = getTypedAnnotation(layout, 'tategaki')
        || getTypedAnnotation(capturedLayout, 'tategaki')
        || getTypedAnnotation(fullLayout, 'tategaki');
    const layoutTitle = getTitleText(layout.title)
        || getTitleText(capturedLayout.title)
        || getTitleText(fullLayout.title)
        || renderedLabels.title;
    const xTitle = getTitleText(layout.xaxis?.title)
        || getTitleText(capturedLayout.xaxis?.title)
        || getTitleText(fullLayout.xaxis?.title)
        || renderedLabels.x;
    const yAxisTitle = getTitleText(layout.yaxis?.title)
        || getTitleText(capturedLayout.yaxis?.title)
        || getTitleText(fullLayout.yaxis?.title)
        || renderedLabels.y;
    const titleSource = layoutTitle ? 'layout' : (bottomTitle ? 'annotation' : 'layout');
    const ySource = yAxisTitle ? 'axis' : (verticalTitle ? 'annotation' : 'axis');
    const nearbyHeading = findNearbyHeadingText(plot, root);
    const defaultTitle = toEditableLabel(
        layoutTitle || bottomTitle?.text || nearbyHeading || 'グラフ'
    );
    const defaultXTitle = toEditableLabel(xTitle);
    const defaultYTitle = toEditableLabel(
        yAxisTitle || verticalTitle?.text,
        ySource === 'annotation' ? '' : ' '
    );
    const masterAxis = root.querySelector('#show-axis-labels');
    const masterTitle = root.querySelector('#show-graph-title');
    const masterDataLabels = root.querySelector('#show-data-labels');
    const dataLabelSnapshots = capturePlotlyDataLabelSnapshots(plot.data);
    const hasMeaningfulLegend = Array.isArray(plot.data)
        && plot.data.some(trace => trace?.showlegend !== false && String(trace?.name || '').trim());

    applyCompactCategoryPlotWidthIfNeeded(plot);

    const sizeDefaults = getVisualizationSizeDefaults(
        plot,
        Number(fullLayout.height || layout.height) || 420
    );
    const defaultBottomMargin = Number(
        layout.margin?.b
        || capturedLayout.margin?.b
        || fullLayout.margin?.b
    ) || 80;
    const editor = createVisualizationEditorShell('plotly', 'この図だけ編集');
    bindIndividualEditor(editor.details, installation);
    const titleField = appendVisualizationTextField(editor.fields, {
        key: 'title',
        label: 'この図のタイトルを表示',
        checked: masterTitle?.checked ?? true,
        value: defaultTitle,
        placeholder: 'グラフタイトル'
    });
    const xField = appendVisualizationTextField(editor.fields, {
        key: 'x-axis',
        label: 'X軸ラベルを表示',
        checked: masterAxis?.checked ?? true,
        value: defaultXTitle,
        placeholder: 'X軸ラベル'
    });
    const yField = appendVisualizationTextField(editor.fields, {
        key: 'y-axis',
        label: 'Y軸ラベルを表示',
        checked: masterAxis?.checked ?? true,
        value: defaultYTitle,
        placeholder: 'Y軸ラベル'
    });
    const legendCheckbox = hasMeaningfulLegend
        ? appendVisualizationToggle(editor.fields, {
            key: 'legend',
            label: '凡例を表示',
            checked: fullLayout.showlegend ?? layout.showlegend ?? true
        })
        : null;
    const supportsLabels = dataLabelSnapshots.some(trace =>
        ['bar', 'pie', 'histogram'].includes(trace.type)
        || (trace.type === 'box' && plot.data[trace.index]?.orientation !== 'h')
        || (trace.type === 'heatmap' && (trace.texttemplate != null || trace.text != null))
        || (trace.type === 'scatter' && trace.mode?.includes('text'))
    );
    const dataLabelsCheckbox = supportsLabels ? appendVisualizationToggle(editor.fields, {
        key: 'data-labels',
        label: 'データラベルを表示',
        checked: masterDataLabels?.checked ?? true
    }) : null;
    const axisRangeControls = appendVisualizationAxisRangeFields(editor.fields, [
        resolvePlotlyAxisRangeDescriptor(plot, capturedLayout, 'x'),
        resolvePlotlyAxisRangeDescriptor(plot, capturedLayout, 'y')
    ]);
    const sizeControls = appendVisualizationSizeFields(editor.fields, {
        widthPercent: sizeDefaults.widthPercent,
        aspectRatio: 'auto',
        height: sizeDefaults.height
    });

    const state = {
        target: plot,
        editor: editor.details,
        titleSource,
        ySource,
        titleAnnotation: bottomTitle ? { ...bottomTitle } : null,
        yAnnotation: verticalTitle ? { ...verticalTitle } : null,
        defaultBottomMargin,
        originalMargins: { ...fullLayout.margin },
        topTitlePadding: getTopTitlePadding(layout.title),
        originalLegend: { ...layout.legend },
        titleCheckbox: titleField.checkbox,
        titleInput: titleField.input,
        xCheckbox: xField.checkbox,
        xInput: xField.input,
        yCheckbox: yField.checkbox,
        yInput: yField.input,
        legendCheckbox,
        dataLabelsCheckbox,
        dataLabelSnapshots,
        axisRangeControls,
        sizeControls,
        sizeDefaults,
        plotSpec: capturedSpec,
        isEditorRedraw: false,
        defaults: {
            title: defaultTitle,
            x: defaultXTitle,
            y: defaultYTitle,
            titleVisible: masterTitle?.checked ?? true,
            axesVisible: masterAxis?.checked ?? true,
            legendVisible: legendCheckbox?.checked ?? false,
            dataLabelsVisible: masterDataLabels?.checked ?? true,
            widthPercent: sizeDefaults.widthPercent,
            aspectRatio: 'auto',
            customRatioWidth: DEFAULT_CUSTOM_ASPECT_RATIO.width,
            customRatioHeight: DEFAULT_CUSTOM_ASPECT_RATIO.height,
            height: sizeDefaults.height
        }
    };

    const apply = () => {
        applyPlotEditorState(state);
        attachVisualizationResizeHandle(plot, sizeControls, apply);
    };
    [
        state.titleCheckbox,
        state.xCheckbox,
        state.yCheckbox,
        state.legendCheckbox,
        state.dataLabelsCheckbox
    ].filter(Boolean).forEach(control => control.addEventListener('change', apply));

    let inputTimer = null;
    [state.titleInput, state.xInput, state.yInput].forEach(input => {
        input.addEventListener('input', () => {
            window.clearTimeout(inputTimer);
            inputTimer = window.setTimeout(apply, 120);
        });
        input.addEventListener('change', apply);
    });
    bindVisualizationAxisRangeControls(axisRangeControls, apply);
    bindVisualizationSizeControls(sizeControls, apply);

    state.reset = async () => {
        if (state.viewRegistration && state.activeViewKey !== state.viewRegistration.defaultView) {
            await switchPlotlyView(state, state.viewRegistration.defaultView);
        }
        state.titleInput.value = state.defaults.title;
        state.xInput.value = state.defaults.x;
        state.yInput.value = state.defaults.y;
        state.titleCheckbox.checked = state.defaults.titleVisible;
        state.xCheckbox.checked = state.defaults.axesVisible;
        state.yCheckbox.checked = state.defaults.axesVisible;
        if (state.legendCheckbox) {
            state.legendCheckbox.checked = state.defaults.legendVisible;
        }
        if (state.dataLabelsCheckbox) {
            state.dataLabelsCheckbox.checked = state.defaults.dataLabelsVisible;
        }
        resetVisualizationAxisRangeControls(state.axisRangeControls);
        state.sizeControls.widthInput.value = String(state.defaults.widthPercent);
        state.sizeControls.ratioSelect.value = state.defaults.aspectRatio;
        state.sizeControls.ratioWidthInput.value = String(state.defaults.customRatioWidth);
        state.sizeControls.ratioHeightInput.value = String(state.defaults.customRatioHeight);
        state.sizeControls.heightInput.value = String(state.defaults.height);
        apply();
    };
    appendVisualizationResetButton(editor.body, state.reset);

    if (!insertVisualizationEditor(plot, editor.details)) {
        delete plot.dataset.visualizationEditorAttached;
        return false;
    }
    const accessibilityId = Math.random().toString(36).slice(2, 11);
    const accessibilityTitle = document.createElement('span');
    accessibilityTitle.id = `plot-title-${accessibilityId}`;
    accessibilityTitle.className = 'sr-only plot-accessible-title';
    const accessibilityDescription = document.createElement('p');
    accessibilityDescription.id = `plot-description-${accessibilityId}`;
    accessibilityDescription.className = 'sr-only plot-accessible-description';
    plot.after(accessibilityTitle, accessibilityDescription);
    state.accessibilityTitle = accessibilityTitle;
    state.accessibilityDescription = accessibilityDescription;
    installation.plotStates.add(state);
    installation.sizeStates.add({
        target: plot,
        applySize: apply,
        sizeControls,
        sizeDefaults,
        titleInput: state.titleInput,
        kind: 'plotly'
    });
    plotEditorStates.set(plot, state);
    const viewRegistration = plotViewRegistrations.get(plot);
    if (viewRegistration) attachPlotlyViewControls(state, viewRegistration);
    if (getTypedAnnotation(layout, 'bracket')) {
        plot.on?.('plotly_relayout', change => handleComparisonZoom(state, change));
    }
    plot.on?.('plotly_restyle', ([changes]) => {
        if (!Object.hasOwn(changes, 'visible')) return;
        if (plot.data.some(trace => trace.type === 'box') || getTypedAnnotation(plot.layout, 'bracket')) apply();
    });
    const updateAccessibilityLocale = () => {
        if (!plot.isConnected) {
            installation.localeCallbacks.delete(updateAccessibilityLocale);
            return;
        }
        updatePlotAccessibility(state);
        updateComparisonHeightNote(state);
    };
    installation.localeCallbacks.add(updateAccessibilityLocale);
    apply();
    return true;
}

function tableClipboardData(table) {
    const copy = table.cloneNode(true);
    if (copy.caption?.hidden || copy.caption?.classList.contains('sr-only')) copy.caption.remove();
    copy.querySelectorAll('script, style, input, select, textarea, [hidden], .sr-only').forEach(el => el.remove());
    copy.querySelectorAll('button, a').forEach(el => el.replaceWith(el.textContent));
    const note = table.closest('.apa-table-wrapper')?.querySelector('.apa-table-note');
    const flatText = element => {
        const clone = element.cloneNode(true);
        clone.querySelectorAll('br').forEach(br => br.replaceWith(' '));
        return clone.textContent.replace(/\s+/g, ' ').trim();
    };
    // Keep merged headers aligned when pasting as plain text into a spreadsheet.
    const rows = Array.from(copy.rows, () => []);
    Array.from(copy.rows).forEach((row, i) => {
        let column = 0;
        for (const cell of row.cells) {
            while (rows[i][column] !== undefined) column++;
            for (let j = i; j < Math.min(i + cell.rowSpan, rows.length); j++) {
                for (let k = 0; k < cell.colSpan; k++) rows[j][column + k] = '';
            }
            rows[i][column] = flatText(cell);
            column += cell.colSpan;
        }
    });
    const lines = rows.map(row => row.join('\t'));
    if (copy.caption) lines.unshift(flatText(copy.caption));
    if (note) lines.push(flatText(note));
    return { text: lines.join('\n'), html: copy.outerHTML + (note?.outerHTML || '') };
}

function bindTableCopy(table, actions) {
    let button = table.closest('.apa-table-wrapper')?.querySelector('.copy-table-btn');
    if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'copy-table-btn visualization-item-editor-reset';
        button.innerHTML = '<i class="fas fa-copy" aria-hidden="true"></i> 表をコピー';
        actions.prepend(button);
    }
    const status = document.createElement('span');
    status.className = 'table-copy-status';
    status.setAttribute('role', 'status');
    button.after(status);
    let timer;
    button.addEventListener('click', async () => {
        window.clearTimeout(timer);
        const english = getLocale() === 'en';
        const { text, html } = tableClipboardData(table);
        try {
            if (navigator.clipboard?.write && window.ClipboardItem) {
                await navigator.clipboard.write([new ClipboardItem({
                    'text/html': new Blob([html], { type: 'text/html' }),
                    'text/plain': new Blob([text], { type: 'text/plain' })
                })]);
            } else {
                await navigator.clipboard.writeText(text);
            }
            status.textContent = english ? 'Copied' : 'コピーしました';
        } catch {
            status.textContent = english ? 'Copy failed. Check browser permissions.' : 'コピーできません。ブラウザの許可を確認してください。';
        }
        timer = window.setTimeout(() => { status.textContent = ''; }, 3500);
    });
}

function enhanceHtmlTable(table, root) {
    if (!table || table.dataset.visualizationEditorAttached) return;
    if (table.closest('.visualization-item-editor')) return;
    table.dataset.visualizationEditorAttached = 'table';

    let caption = table.querySelector(':scope > caption');
    const hadCaption = Boolean(caption);
    if (!caption) {
        caption = document.createElement('caption');
        caption.className = 'editable-table-caption';
        table.prepend(caption);
    }

    const defaultTitle = (
        caption.textContent?.trim()
        || table.getAttribute('aria-label')?.trim()
        || findNearbyHeadingText(table, root)
        || '分析結果表'
    );
    table.querySelectorAll('thead th').forEach(header => {
        header.scope = Number(header.colSpan) > 1 ? 'colgroup' : 'col';
    });
    table.querySelectorAll('tbody tr').forEach(row => {
        const firstCell = row.cells[0];
        if (!firstCell) return;
        if (firstCell.tagName === 'TH') firstCell.scope = 'row';
        else if (!firstCell.hasAttribute('role')) firstCell.setAttribute('role', 'rowheader');
    });
    const editor = createVisualizationEditorShell('table', '表タイトル');
    const titleField = appendVisualizationTextField(editor.fields, {
        key: 'table-title',
        label: '表タイトルを表示',
        checked: !caption.hidden,
        value: defaultTitle,
        placeholder: '表タイトル'
    });

    const apply = () => {
        caption.textContent = titleField.input.value;
        caption.hidden = false;
        caption.classList.toggle('sr-only', !titleField.checkbox.checked);
        table.dataset.tableTitle = titleField.input.value;
    };
    titleField.checkbox.addEventListener('change', apply);
    titleField.input.addEventListener('input', apply);
    appendVisualizationResetButton(editor.body, () => {
        titleField.input.value = defaultTitle;
        titleField.checkbox.checked = true;
        apply();
    });

    if (!insertVisualizationEditor(table, editor.details)) {
        delete table.dataset.visualizationEditorAttached;
        if (!hadCaption) caption.remove();
        return;
    }
    bindTableCopy(table, editor.body.querySelector('.visualization-item-editor-actions'));
    apply();
}

function enhanceCanvasFigure(target, root, installation) {
    if (!target || target.dataset.visualizationEditorAttached) return;
    target.dataset.visualizationEditorAttached = 'canvas';

    const panel = target.closest('.tm-result-panel') || target.parentElement;
    const heading = panel?.querySelector('.tm-visual-heading h6, h5, h4');
    const renderedDefaultTitle = heading?.textContent?.trim()
        || findNearbyHeadingText(target, root)
        || '可視化';
    const sourceDefaultTitle = getSourceText(heading) || renderedDefaultTitle;
    const localizedDefaultTitles = {
        ja: sourceDefaultTitle,
        en: translateText(sourceDefaultTitle, 'en', { preserveUserTerms: true })
    };
    const defaultTitle = localizedDefaultTitles[getLocale()] || sourceDefaultTitle;
    const legend = target.id ? document.getElementById(`${target.id}-legend`) : null;
    const downloadButton = panel?.querySelector(`.download-btn[data-target="${target.id}"]`);
    const sizeDefaults = getVisualizationSizeDefaults(target, 420);
    const editor = createVisualizationEditorShell('canvas', 'この図だけ編集');
    bindIndividualEditor(editor.details, installation);
    const titleField = appendVisualizationTextField(editor.fields, {
        key: 'title',
        label: 'この図のタイトルを表示',
        checked: !heading?.hidden,
        value: defaultTitle,
        placeholder: 'グラフタイトル'
    });
    const legendCheckbox = legend
        ? appendVisualizationToggle(editor.fields, {
            key: 'legend',
            label: '凡例を表示',
            checked: !legend.hidden
        })
        : null;
    const sizeControls = appendVisualizationSizeFields(editor.fields, {
        widthPercent: sizeDefaults.widthPercent,
        aspectRatio: 'auto',
        height: sizeDefaults.height
    });
    let lastDimensions = null;

    const applyTitleMetadata = () => {
        if (heading) {
            heading.textContent = titleField.input.value;
            heading.hidden = !titleField.checkbox.checked;
        }
        const visibleTitle = titleField.checkbox.checked ? titleField.input.value : '';
        target.dataset.visualTitle = visibleTitle;
        const canvas = target.tagName === 'CANVAS' ? target : target.querySelector('canvas');
        if (canvas) canvas.dataset.visualTitle = visibleTitle;
        if (downloadButton) {
            downloadButton.setAttribute(
                'aria-label',
                `${titleField.input.value || '図'}をPNG画像で保存`
            );
        }
    };
    const apply = () => {
        applyTitleMetadata();
        const dimensions = resolveVisualizationDimensions(target, sizeControls, sizeDefaults);
        const sizeChanged = !lastDimensions
            || lastDimensions.width !== dimensions.width
            || lastDimensions.height !== dimensions.height;
        if (sizeChanged && typeof target.__easyStatResizeFigure === 'function') {
            target.__easyStatResizeFigure(dimensions);
        }
        lastDimensions = dimensions;
        applyVisualizationBox(target, dimensions);
        const canvas = target.tagName === 'CANVAS' ? target : target.querySelector('canvas');
        if (canvas) {
            canvas.dataset.visualLegendVisible = String(legendCheckbox?.checked ?? true);
            canvas.dataset.visualWidthPercent = String(dimensions.widthPercent);
            canvas.dataset.visualAspectRatio = dimensions.aspectRatio;
            canvas.dataset.visualHeight = String(dimensions.height);
        }
        target.dataset.visualLegendVisible = String(legendCheckbox?.checked ?? true);
        if (legend && legendCheckbox) legend.hidden = !legendCheckbox.checked;
        attachVisualizationResizeHandle(target, sizeControls, apply);
    };
    titleField.checkbox.addEventListener('change', apply);
    titleField.input.addEventListener('input', apply);
    legendCheckbox?.addEventListener('change', apply);
    bindVisualizationSizeControls(sizeControls, apply);
    const reset = () => {
        titleField.input.value = localizedDefaultTitles[getLocale()] || sourceDefaultTitle;
        titleField.checkbox.checked = true;
        if (legendCheckbox) legendCheckbox.checked = true;
        sizeControls.widthInput.value = String(sizeDefaults.widthPercent);
        sizeControls.ratioSelect.value = 'auto';
        sizeControls.ratioWidthInput.value = String(DEFAULT_CUSTOM_ASPECT_RATIO.width);
        sizeControls.ratioHeightInput.value = String(DEFAULT_CUSTOM_ASPECT_RATIO.height);
        sizeControls.heightInput.value = String(sizeDefaults.height);
        apply();
    };
    appendVisualizationResetButton(editor.body, reset);

    if (!insertVisualizationEditor(target, editor.details)) {
        delete target.dataset.visualizationEditorAttached;
        return;
    }
    const updateLocale = () => {
        if (!target.isConnected) {
            installation.localeCallbacks.delete(updateLocale);
            return;
        }
        if (Object.values(localizedDefaultTitles).includes(titleField.input.value)) {
            titleField.input.value = localizedDefaultTitles[getLocale()] || sourceDefaultTitle;
            applyTitleMetadata();
        }
    };
    installation.localeCallbacks.add(updateLocale);
    installation.sizeStates.add({
        target,
        applySize: apply,
        sizeControls,
        sizeDefaults,
        titleInput: titleField.input,
        titleCheckbox: titleField.checkbox,
        legendCheckbox,
        editor: editor.details,
        reset,
        kind: 'canvas'
    });
    apply();
}

/**
 * Adds editable title, axis, legend, size, aspect-ratio, and table-caption controls.
 * A MutationObserver covers figures and tables created after the analysis button is pressed.
 * @param {HTMLElement|string} root - Analysis result root element or ID.
 * @returns {{refresh: Function, disconnect: Function}|null}
 */
export function installVisualizationEditors(root) {
    const target = typeof root === 'string' ? document.getElementById(root) : root;
    if (!target) return null;
    installPlotlySpecCapture();

    const existing = visualizationEditorInstallations.get(target);
    if (existing) {
        existing.refresh();
        return existing.api;
    }

    const installation = {
        plotStates: new Set(),
        sizeStates: new Set(),
        scheduled: false,
        observer: null,
        resizeObserver: null,
        resizeTimer: null,
        lastWidth: target.getBoundingClientRect().width,
        refresh: null,
        masterListener: null,
        bulkEditor: null,
        bulkControls: null,
        localeCallbacks: new Set(),
        localeListener: null,
        api: null
    };

    const refresh = () => {
        installation.scheduled = false;
        let waitingForPlot = false;
        installation.plotStates.forEach(state => {
            if (!state.target.isConnected) installation.plotStates.delete(state);
        });
        installation.sizeStates.forEach(state => {
            if (!state.target.isConnected) installation.sizeStates.delete(state);
        });

        target.querySelectorAll('.js-plotly-plot').forEach(plot => {
            if (!enhancePlotlyFigure(plot, target, installation)) waitingForPlot = true;
        });
        target.querySelectorAll('table').forEach(table => {
            enhanceHtmlTable(table, target);
        });
        target.querySelectorAll('canvas.tm-wordcloud-canvas, .tm-network-canvas').forEach(figure => {
            if (figure.tagName === 'CANVAS' && figure.closest('.tm-network-canvas')) return;
            enhanceCanvasFigure(figure, target, installation);
        });
        ensureVisualizationBulkEditor(target, installation);
        if (waitingForPlot) window.setTimeout(scheduleRefresh, 50);
    };
    installation.refresh = refresh;

    const scheduleRefresh = () => {
        if (installation.scheduled) return;
        installation.scheduled = true;
        queueMicrotask(refresh);
    };

    installation.observer = new MutationObserver(scheduleRefresh);
    installation.observer.observe(target, { childList: true, subtree: true });
    if (window.ResizeObserver) {
        installation.resizeObserver = new ResizeObserver(() => {
            const width = target.getBoundingClientRect().width;
            if (Math.abs(width - installation.lastWidth) < 1) return;
            installation.lastWidth = width;
            window.clearTimeout(installation.resizeTimer);
            installation.resizeTimer = window.setTimeout(() => {
                installation.sizeStates.forEach(state => {
                    if (state.target.isConnected) state.applySize();
                });
            }, 100);
        });
        installation.resizeObserver.observe(target);
    }

    installation.masterListener = event => {
        if (!Object.hasOwn(FIGURE_TOGGLE_KEYS, event.target.id)
            || !installation.bulkControls?.host.contains(event.target)) return;
        const keys = FIGURE_TOGGLE_KEYS[event.target.id];
        // The legacy per-analysis listeners redraw entire figures. Once the shared
        // editors are ready, update just the requested property on the live plots.
        event.stopPropagation();
        const visible = event.target.checked;
        for (const state of editableFigures(installation)) {
            const controls = keys.map(key => state[key]).filter(Boolean);
            if (!controls.length) continue;
            controls.forEach(control => { control.checked = visible; });
            if (state.kind === 'canvas') state.applySize();
            else applyPlotEditorState(state);
        }
        syncFigureToolbar(installation);
    };
    target.addEventListener('change', installation.masterListener, true);
    installation.localeListener = () => {
        installation.localeCallbacks.forEach(callback => callback());
    };
    document.addEventListener('easystat:localechange', installation.localeListener);

    const api = {
        refresh,
        disconnect: () => {
            installation.observer?.disconnect();
            installation.resizeObserver?.disconnect();
            window.clearTimeout(installation.resizeTimer);
            target.removeEventListener('change', installation.masterListener, true);
            document.removeEventListener('easystat:localechange', installation.localeListener);
            installation.localeCallbacks.clear();
            visualizationEditorInstallations.delete(target);
        }
    };
    installation.api = api;
    visualizationEditorInstallations.set(target, installation);
    refresh();
    return api;
}

/**
 * Creates visualization controls (Axis Labels and Graph Title toggles).
 * @param {HTMLElement|string} container - The container element or ID.
 * @returns {Object} An object containing the checkbox elements { axisControl, titleControl }.
 */
export function createVisualizationControls(container) {
    const target = typeof container === 'string' ? document.getElementById(container) : container;
    if (!target) return null;

    const previousAxisChecked = (
        target.querySelector('#show-axis-labels')
        || document.querySelector('#show-axis-labels')
    )?.checked;
    const previousTitleChecked = (
        target.querySelector('#show-graph-title')
        || document.querySelector('#show-graph-title')
    )?.checked;
    const previousDataLabelsChecked = (
        target.querySelector('#show-data-labels')
        || document.querySelector('#show-data-labels')
    )?.checked;

    // These IDs are intentionally shared by every analysis, so only one
    // visualization-control set may exist in the active analysis view.
    const staleWrappers = new Set();
    document.querySelectorAll('#show-axis-labels, #show-graph-title, #show-data-labels').forEach(control => {
        if (target.contains(control)) return;
        const wrapper = control.closest('.visualization-controls')
            || control.parentElement?.parentElement;
        if (wrapper && wrapper !== target) staleWrappers.add(wrapper);
    });
    staleWrappers.forEach(wrapper => wrapper.remove());

    const wrapper = document.createElement('div');
    wrapper.className = 'visualization-controls';
    wrapper.dataset.visualizationControls = 'true';
    const quick = document.createElement('div');
    quick.className = 'figure-quick';
    const axisControl = addFigureToggle(quick, 'show-axis-labels', '軸ラベルを表示', previousAxisChecked);
    const titleControl = addFigureToggle(quick, 'show-graph-title', 'グラフタイトルを表示', previousTitleChecked);
    const dataLabelsControl = addFigureToggle(quick, 'show-data-labels', 'データラベルを表示', previousDataLabelsChecked);
    wrapper.append(quick);
    target.replaceChildren(wrapper);
    return { axisControl, titleControl, dataLabelsControl };
}

function addFigureToggle(parent, id, text, checked = true) {
    const label = document.createElement('label');
    label.className = 'figure-toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = checked;
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    parent.append(label);
    return input;
}

/**
 * Adds significance brackets and annotations to a Plotly layout.
 * Automatically handles vertical stacking to prevent overlaps.
 * 
 * @param {Object} layout - The Plotly layout object to modify (in-place).
 * @param {Array} pairs - Array of comparison objects: { g1: string, g2: string, significance: string, p: number }
 * @param {Object|Array} xMap - Mapping of group names to x-coordinates (or array of group names in order).
 * @param {number} yMax - The maximum y-value of the data (baseline for brackets).
 * @param {number} yRange - The total range of the y-axis (used for scaling offsets).
 * @param {Object} options - yMin and baselineZero options for the visible range.
 */
export function addSignificanceBrackets(layout, pairs, xMap, yMax, yRange, options = {}) {
    // Group IDs such as 10 and 20 are category names, not coordinates.
    if (Array.isArray(xMap)) layout.xaxis = { ...layout.xaxis, type: 'category' };
    if (!pairs || pairs.length === 0) return;

    const position = group => {
        if (!Array.isArray(xMap)) return xMap[group];
        const index = xMap.indexOf(group);
        return index < 0 ? undefined : index;
    };
    const comparisons = pairs.map(pair => ({
        x1: position(pair.g1), x2: position(pair.g2), text: pair.significance
    }));
    const lower = Number.isFinite(options.yMin) ? options.yMin : Math.min(0, yMax - yRange);
    const result = comparisonBrackets(comparisons, lower, yMax, {
        baselineZero: options.baselineZero !== false, range: yRange
    });
    if (!result.annotations.length) return;
    (layout.shapes ??= []).push(...result.shapes);
    (layout.annotations ??= []).push(...result.annotations);
    const [min, max] = layout.yaxis?.range || [Infinity, -Infinity];
    layout._recommendedMinY = Math.min(min, result.recommendedMinY);
    layout._recommendedMaxY = Math.max(max, result.recommendedMaxY);
    layout.yaxis = {
        ...layout.yaxis, autorange: false,
        range: [layout._recommendedMinY, layout._recommendedMaxY]
    };
}


// Keep this for backward compatibility if needed, or remove if all usages are updated.
// For now, I'll remove it as I plan to update all usages.
// export function createAxisLabelControl... REMOVED

// 縦書き（Tategaki）文字列への変換
export function toTategaki(text) {
    if (!text) return '';
    return text.split('').join('<br>');
}

// 縦書きタイトルの注釈オブジェクト生成
export function getTategakiAnnotation(text, x = -0.08, y = 0.5) {
    if (!text) return null;
    return {
        text: toTategaki(text),
        xref: 'paper',
        yref: 'paper',
        x: x,
        y: y,
        showarrow: false,
        xanchor: 'right',
        yanchor: 'middle',
        font: { size: 14, color: '#444' },
        _annotationType: 'tategaki'
    };
}

// グラフ下部のタイトル注釈オブジェクト生成
export function getBottomTitleAnnotation(text) {
    if (!text) return null;
    return {
        text: text,
        xref: 'paper',
        yref: 'paper',
        x: 0.5,
        y: -0.25, // Bottom position
        xanchor: 'center',
        yanchor: 'top',
        showarrow: false,
        font: { size: 16, color: '#2c3e50', weight: 'bold' }, // Slightly larger and bold
        _annotationType: 'bottomTitle'
    };
}

/**
 * Generates an APA-style HTML table string.
 * @param {string} tableId - The ID for the table container (used for copy function if needed, though this returns HTML).
 * @param {string} title - The table caption/title (e.g., "Table 1. Results...").
 * @param {string[]} headerRow - Array of strings for the header columns.
 * @param {Array<Array<string|number>>} dataRows - 2D array of cell data.
 * @param {string} note - text for the "Note." section below the table.
 * @returns {string} The complete HTML string for the table container.
 */
export function generateAPATableHtml(tableId, title, headerRow, dataRows, note) {
    const tableStyle = `border-collapse: collapse; width: 100%; font-family: ${CHART_FONT_FAMILY}; color: #000; margin-bottom: 0.5rem; font-size: 0.95rem; line-height: 1.5;`;
    const captionStyle = "text-align: center; font-weight: normal; margin-bottom: 0.6em; font-size: 1.05em; font-style: normal;";
    const theadStyle = "border-top: 2px solid #000; border-bottom: 1px solid #000;";
    const thStyle = "padding: 0.4em 0.6em; text-align: center; font-weight: normal; white-space: nowrap;";
    const tbodyStyle = "border-bottom: 2px solid #000;";
    const tdStyle = "padding: 0.35em 0.6em; text-align: center;";
    const firstColStyle = "padding: 0.35em 0.6em; text-align: left;";

    let html = `<div id="${tableId}_container" class="apa-table-wrapper" style="background:white; padding:1rem 1.2rem; border: 1px solid #e2e8f0; border-radius: 4px; overflow-x: auto;">
        <table id="${tableId}" style="${tableStyle}">
            <caption style="${captionStyle}">${title}</caption>
            <thead style="${theadStyle}">
                <tr>`;

    headerRow.forEach((h, i) => {
        html += `<th style="${i === 0 ? firstColStyle + ' font-weight: normal;' : thStyle}">${h}</th>`;
    });

    html += `   </tr>
            </thead>
            <tbody style="${tbodyStyle}">`;

    dataRows.forEach(row => {
        html += '<tr>';
        row.forEach((cell, i) => {
            html += `<td style="${i === 0 ? firstColStyle : tdStyle}">${cell}</td>`;
        });
        html += '</tr>';
    });

    html += `   </tbody>
        </table>`;

    if (note) {
        html += `<div class="apa-table-note" style="font-size: 0.85em; margin-top: 0.4em; font-family: ${CHART_FONT_FAMILY}; color: #333;">${note}</div>`;
    }

    html += `
        <button type="button" class="copy-table-btn btn btn-sm btn-outline-secondary" style="margin-top: 0.5rem; font-family: sans-serif; font-size: 0.8rem;">
            <i class="fas fa-copy"></i> 表をコピー
        </button>
    </div>
    `;

    return html;
}

// ==========================================
// Interpretation Helpers
// ==========================================

export const InterpretationHelper = {
    /**
     * P値の判定とフォーマット
     * @param {number} p - P値
     * @returns {object} { text, isSignificant, stars }
     */
    evaluatePValue(p) {
        if (p == null || !Number.isFinite(Number(p)) || p < 0 || p > 1) return { text: "-", isSignificant: false, stars: "", invalid: true };
        p = Number(p);
        const symbol = getSignificanceSymbol(p);
        return {
            text: formatPValue(p),
            isSignificant: p < 0.05,
            stars: symbol === 'n.s.' ? '' : symbol
        };
    },

    /**
     * 相関係数の解釈
     * @param {number} r - 相関係数
     * @param {number} p - P値
     * @param {string} var1 - 変数1の名前
     * @param {string} var2 - 変数2の名前
     * @returns {string} 解釈文
     */
    interpretCorrelation(r, p, var1, var2, n, method = 'pearson') {
        const symbol = method === 'spearman' ? 'ρ' : 'r';
        const sample = Number.isInteger(n) ? `, n = ${n}` : '';
        const absR = Math.abs(r);
        const pEval = this.evaluatePValue(p);

        let strength = "";
        let strengthEn = "";
        if (absR < 0.2) { strength = "非常に弱い"; strengthEn = "very weak"; }
        else if (absR < 0.4) { strength = "弱い"; strengthEn = "weak"; }
        else if (absR < 0.7) { strength = "中程度の"; strengthEn = "moderate"; }
        else { strength = "強い"; strengthEn = "strong"; }

        let direction = r > 0 ? "正" : "負";
        if (absR < 0.1) direction = ""; // ほぼ無相関なら方向言及しない

        let text = `「<strong>${var1}</strong>」と「<strong>${var2}</strong>」`;
        let english = '';

        if (pEval.isSignificant) {
            text += `には、<mark class="finding">統計上はっきりした<strong>${strength}${direction}の相関</strong>がありました</mark> <span class="finding-stats">(<em>${symbol}</em> = ${r.toFixed(2)}${sample}, ${pEval.text})</span>。`;
            if (r > 0) text += `<br>つまり、<strong>${var1}が高いほど、${var2}も高い</strong>傾向があります。`;
            else text += `<br>つまり、<strong>${var1}が高いほど、${var2}は低い</strong>傾向があります。`;
            text += '<br>ただし、相関だけでは原因と結果の関係は分かりません。';
            const directionEn = r > 0 ? 'positive' : 'negative';
            const trendEn = r > 0
                ? `Higher values of <strong>${var1}</strong> tended to occur with higher values of <strong>${var2}</strong>.`
                : `Higher values of <strong>${var1}</strong> tended to occur with lower values of <strong>${var2}</strong>.`;
            english = `<strong>${var1}</strong> and <strong>${var2}</strong> had <mark class="finding">a statistically clear <strong>${strengthEn} ${directionEn} correlation</strong></mark> <span class="finding-stats">(<em>${symbol}</em> = ${r.toFixed(2)}${sample}, ${pEval.text})</span>.<br>${trendEn}<br>Correlation alone does not establish cause and effect.`;
        } else {
            text += `の相関は、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(<em>${symbol}</em> = ${r.toFixed(2)}${sample}, ${formatPValue(p, { html: true })})</span>。`;
            text += '<br>ただし、この結果だけで「無関係」とは決められません。相関係数の大きさと散布図も見ます。';
            english = `The correlation between <strong>${var1}</strong> and <strong>${var2}</strong> was <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(<em>${symbol}</em> = ${r.toFixed(2)}${sample}, ${formatPValue(p, { html: true })})</span>.<br>This does not establish that the variables are unrelated. Also inspect the size of <em>r</em> and the scatterplot.`;
        }
        return bilingualHtml(text, english);
    },

    /**
     * T検定（平均値の差）の解釈
     * @param {number} p - P値
     * @param {number} mean1 - 群1の平均
     * @param {number} mean2 - 群2の平均
     * @param {string[]} groupNames - [群1名, 群2名] Or 変数名ペア
     * @param {number} d - 効果量 (Cohen's d)
     * @param {string} varName - 従属変数名 (Optional)
     * @param {object} options - 表示設定 { includeCaution: true, comparisonType: 'independent' }
     * @returns {string} 解釈文
     */
    interpretTTest(p, mean1, mean2, groupNames, d, varName = "", options = {}) {
        const pEval = this.evaluatePValue(p);
        const g1 = groupNames[0];
        const g2 = groupNames[1];
        const variableLead = varName ? `「<strong>${varName}</strong>」では、` : "";
        const isReferenceComparison = /^検定値/u.test(g2);
        const includeCaution = options.includeCaution !== false;
        const comparisonType = options.comparisonType || 'independent';

        let dText = "";
        let dTextEn = "";
        if (d !== undefined && d !== null) {
            const absD = Math.abs(d);
            let dSize = "";
            let dSizeEn = "";
            if (absD < 0.2) dSize = "ごくわずか";
            else if (absD < 0.5) dSize = "小";
            else if (absD < 0.8) dSize = "中程度";
            else dSize = "大";
            if (absD < 0.2) dSizeEn = "negligible";
            else if (absD < 0.5) dSizeEn = "small";
            else if (absD < 0.8) dSizeEn = "medium";
            else dSizeEn = "large";
            const dLabel = comparisonType === 'paired' ? '<em>d</em><sub>z</sub>' : '<em>d</em>';
            dText = `, ${dLabel} = ${d.toFixed(2)} [${dSize}]`;
            dTextEn = `, ${dLabel} = ${d.toFixed(2)} [${dSizeEn}]`;
        }

        if (isReferenceComparison) {
            const direction = mean1 === mean2 ? '同じで' : `基準値より${mean1 > mean2 ? '高く' : '低く'}`;
            const conclusion = pEval.isSignificant
                ? '差は統計上はっきりしていました'
                : '差は、今回のデータでは統計上はっきりしませんでした';
            const caution = pEval.isSignificant
                ? '差の大きさは、効果量、95%信頼区間、グラフで見ます。'
                : 'ただし、この結果だけで「基準値と同じ」とは決められません。';
            const japanese = `${variableLead}平均は${direction}、<mark class="finding">${conclusion}</mark> <span class="finding-stats">(${pEval.text}${dText})</span>。` +
                (includeCaution ? `<br>${caution}` : '');
            const directionEn = mean1 === mean2 ? 'equal to the reference value' : `${mean1 > mean2 ? 'higher' : 'lower'} than the reference value`;
            const conclusionEn = pEval.isSignificant
                ? 'the difference was statistically clear'
                : 'the difference was not statistically clear in this sample';
            const cautionEn = pEval.isSignificant
                ? 'Use the effect size, 95% confidence interval, and graph to judge the size of the difference.'
                : 'This result does not establish that the mean equals the reference value.';
            const english = `${varName ? `For <strong>${varName}</strong>, ` : ''}the mean was ${directionEn}, and <mark class="finding">${conclusionEn}</mark> <span class="finding-stats">(${pEval.text}${dTextEn})</span>.` +
                (includeCaution ? `<br>${cautionEn}` : '');
            return bilingualHtml(japanese, english);
        }

        if (pEval.isSignificant) {
            const high = mean1 > mean2 ? g1 : g2;
            const low = mean1 > mean2 ? g2 : g1;
            const japanese = `${variableLead}<strong>${high}</strong>の平均が<strong>${low}</strong>より高く、<mark class="finding">差は統計上はっきりしていました</mark> <span class="finding-stats">(${pEval.text}${dText})</span>。` +
                (includeCaution ? '<br>差の大きさは、効果量、95%信頼区間、グラフで見ます。' : '');
            const english = `${varName ? `For <strong>${varName}</strong>, ` : ''}the mean was higher in <strong>${high}</strong> than in <strong>${low}</strong>, and the difference was <mark class="finding">statistically clear</mark> <span class="finding-stats">(${pEval.text}${dTextEn})</span>.` +
                (includeCaution ? '<br>Use the effect size, 95% confidence interval, and graph to judge the size of the difference.' : '');
            return bilingualHtml(japanese, english);
        } else {
            const sameText = comparisonType === 'paired' ? '2回の測定に変化がない' : '2群の平均が同じ';
            const japanese = `${variableLead}「<strong>${g1}</strong>」と「<strong>${g2}</strong>」の平均差は、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(${formatPValue(p, { html: true })}${dText})</span>。` +
                (includeCaution ? `<br>ただし、この結果だけで「${sameText}」とは決められません。` : '');
            const cautionEn = comparisonType === 'paired'
                ? 'This result does not establish that there was no change between measurements.'
                : 'This result does not establish that the two group means are equal.';
            const english = `${varName ? `For <strong>${varName}</strong>, ` : ''}the mean difference between <strong>${g1}</strong> and <strong>${g2}</strong> was <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(${formatPValue(p, { html: true })}${dTextEn})</span>.` +
                (includeCaution ? `<br>${cautionEn}` : '');
            return bilingualHtml(japanese, english);
        }
    },

    /**
     * 分散分析 (ANOVA) の解釈
     * @param {number} p - P値
     * @param {number} eta2 - 効果量 (Eta-squared or Partial Eta-squared)
     * @param {string} factorName - 要因名
     * @param {string} varName - 従属変数名 (Optional)
     * @param {object} options - オプション { isPartial: false }
     * @returns {string} 解釈文
     */
    interpretANOVA(p, eta2, factorName, varName = "", options = {}) {
        const pEval = this.evaluatePValue(p);
        const variableLead = varName ? `「<strong>${varName}</strong>」では、` : "";
        const etaSymbol = options.isPartial ? 'η<sub>p</sub>²' : 'η²';

        let etaText = "";
        let etaTextEn = "";
        if (eta2 !== undefined && eta2 !== null) {
            let size = "";
            let sizeEn = "";
            if (eta2 < 0.01) size = "ごくわずか";
            else if (eta2 < 0.06) size = "小";
            else if (eta2 < 0.14) size = "中程度";
            else size = "大";
            if (eta2 < 0.01) sizeEn = "negligible";
            else if (eta2 < 0.06) sizeEn = "small";
            else if (eta2 < 0.14) sizeEn = "medium";
            else sizeEn = "large";
            etaText = `, <em>${etaSymbol}</em> = ${eta2.toFixed(2)} [${size}]`;
            etaTextEn = `, <em>${etaSymbol}</em> = ${eta2.toFixed(2)} [${sizeEn}]`;
        }

        if (pEval.isSignificant) {
            const japanese = `${variableLead}要因「<strong>${factorName}</strong>」による平均の違いが、<mark class="finding">統計上はっきりしていました</mark> <span class="finding-stats">(${pEval.text}${etaText})</span>。<br>` +
                '少なくとも1つの平均がほかと違う結果です。どの組み合わせかは多重比較、差の大きさは効果量で見ます。';
            const english = `${varName ? `For <strong>${varName}</strong>, ` : ''}mean differences across levels of <strong>${factorName}</strong> were <mark class="finding">statistically clear</mark> <span class="finding-stats">(${pEval.text}${etaTextEn})</span>.<br>At least one mean differed. Use post-hoc comparisons to locate the differences and the effect size to judge their magnitude.`;
            return bilingualHtml(japanese, english);
        } else {
            const japanese = `${variableLead}要因「<strong>${factorName}</strong>」による平均の違いは、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(${formatPValue(p, { html: true })}${etaText})</span>。<br>` +
                'ただし、この結果だけで「すべての平均が同じ」とは決められません。';
            const english = `${varName ? `For <strong>${varName}</strong>, ` : ''}mean differences across levels of <strong>${factorName}</strong> were <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(${formatPValue(p, { html: true })}${etaTextEn})</span>.<br>This result does not establish that all means are equal.`;
            return bilingualHtml(japanese, english);
        }
    },

    /**
     * カイ二乗検定の解釈
     * @param {number} p - P値
     * @param {number} cramerV - クラメールのV
     * @returns {string} 解釈文
     */
    interpretChiSquare(p, cramerV, rowVar = "", colVar = "") {
        const pEval = this.evaluatePValue(p);
        const varsText = (rowVar && colVar) ? `「<strong>${rowVar}</strong>」と「<strong>${colVar}</strong>」` : "2つの変数";
        const pNumber = Number(p);
        const exactPText = Number.isFinite(pNumber)
            ? (pNumber < 0.001 ? "<em>p</em> &lt; .001" : `<em>p</em> = ${pNumber.toFixed(3)}`)
            : "<em>p</em> = -";

        let vText = "";
        let vTextEn = "";
        if (cramerV !== undefined && cramerV !== null) {
            let size = "";
            let sizeEn = "";
            if (cramerV < 0.1) size = "ごくわずか";
            else if (cramerV < 0.3) size = "小";
            else if (cramerV < 0.5) size = "中程度";
            else size = "大";
            if (cramerV < 0.1) sizeEn = "negligible";
            else if (cramerV < 0.3) sizeEn = "small";
            else if (cramerV < 0.5) sizeEn = "medium";
            else sizeEn = "large";
            vText = `, <em>V</em> = ${cramerV.toFixed(2)} [${size}]`;
            vTextEn = `, <em>V</em> = ${cramerV.toFixed(2)} [${sizeEn}]`;
        }

        if (pEval.isSignificant) {
            const japanese = `${varsText}には、<mark class="finding">統計上はっきりした<strong>関連</strong>がありました</mark> <span class="finding-stats">(${pEval.text}${vText})</span>。<br>` +
                `どの組み合わせが予想より多いか、少ないかは、調整済み残差の表で見ます。`;
            const subjectEn = rowVar && colVar ? `<strong>${rowVar}</strong> and <strong>${colVar}</strong>` : 'The two variables';
            const english = `${subjectEn} had <mark class="finding">a statistically clear <strong>association</strong></mark> <span class="finding-stats">(${pEval.text}${vTextEn})</span>.<br>Use adjusted residuals to identify combinations that occurred more or less often than expected.`;
            return bilingualHtml(japanese, english);
        } else {
            const trendText = pNumber < 0.1
                ? `p値は.05以上.10未満です。5%基準では「関連あり」と判断しません。<br>`
                : "";
            const japanese = `${varsText}の関連は、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(${exactPText}${vText})</span>。<br>` +
                trendText +
                `ただし、この結果だけで「互いに無関係」とは決められません。期待度数と残差の表も見ます。`;
            const subjectEn = rowVar && colVar ? `<strong>${rowVar}</strong> and <strong>${colVar}</strong>` : 'The two variables';
            const thresholdEn = pNumber < 0.1 ? 'The p value was between .05 and .10, which does not meet the 5% criterion.<br>' : '';
            const english = `The association between ${subjectEn} was <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(${exactPText}${vTextEn})</span>.<br>${thresholdEn}This result does not establish that the variables are unrelated. Also inspect expected counts and residuals.`;
            return bilingualHtml(japanese, english);
        }
    },

    /**
     * 回帰分析の解釈
     * @param {number} r2 - 決定係数
     * @param {number} p - モデルのP値
     * @param {string} depVar - 目的変数名
     * @param {Array} coeffs - 係数情報の配列 [{name, beta, p, stdBeta}]
     * @returns {string} 解釈文
     */
    interpretRegression(r2, p, depVar, coeffs) {
        const pEval = this.evaluatePValue(p);
        let text = "";
        let english = "";

        if (pEval.isSignificant) {
            text += `この回帰モデルは、<mark class="finding">切片だけのモデルよりデータに合っていました</mark> <span class="finding-stats">(${pEval.text})</span>。`;
            text += `この標本では、説明変数全体で「<strong>${depVar}</strong>」のばらつきの約<strong>${(r2 * 100).toFixed(1)}%</strong>を説明しています (R² = ${r2.toFixed(2)})。<br>`;
            english += `The regression model <mark class="finding">fit the data better than an intercept-only model</mark> <span class="finding-stats">(${pEval.text})</span>. In this sample, the explanatory variables accounted for about <strong>${(r2 * 100).toFixed(1)}%</strong> of the variability in <strong>${depVar}</strong> (R² = ${r2.toFixed(2)}).<br>`;

            const sigCoeffs = coeffs.filter(c => c.p < 0.05);
            if (sigCoeffs.length > 0) {
                text += `ほかの説明変数を同じ値にそろえて比べると、次の変数との関係が統計上はっきりしました。<ul style='margin-top:0.5rem; margin-bottom: 0;'>`;
                english += `Holding the other explanatory variables constant, these relationships were statistically clear:<ul style='margin-top:0.5rem; margin-bottom: 0;'>`;
                sigCoeffs.forEach(c => {
                    const dir = c.beta > 0 ? "正の関係" : "負の関係";
                    const standardizedInfo = c.stdBeta !== undefined ? `標準化係数 β=${c.stdBeta.toFixed(2)}` : `係数 B=${c.beta.toFixed(2)}`;
                    text += `<li><strong>${c.name}</strong>：${dir} (${standardizedInfo})</li>`;
                    const dirEn = c.beta > 0 ? 'positive relationship' : 'negative relationship';
                    const coefficientEn = c.stdBeta !== undefined ? `standardized β = ${c.stdBeta.toFixed(2)}` : `B = ${c.beta.toFixed(2)}`;
                    english += `<li><strong>${c.name}</strong>: ${dirEn} (${coefficientEn})</li>`;
                });
                text += `</ul>`;
                english += `</ul>`;
            } else {
                text += `モデル全体には関係がありましたが、個々の説明変数では統計上はっきりした関係がありませんでした。変数どうしの重なりも確認します。`;
                english += 'The overall model was informative, but no individual explanatory variable had a statistically clear relationship. Check overlap among predictors.';
            }
        } else {
            text += `この回帰モデルは、今回のデータでは<mark class="finding">切片だけのモデルよりよいとは判断できませんでした</mark> <span class="finding-stats">(${formatPValue(p, { html: true })})</span>。<br>`;
            text += `ただし、この結果だけで「予測に使えない」とは決められません。別のデータでも精度を確かめます。`;
            english += `This regression model <mark class="finding">did not fit statistically better than an intercept-only model in this sample</mark> <span class="finding-stats">(${formatPValue(p, { html: true })})</span>.<br>This result does not establish that the model has no predictive value. Evaluate it with new data.`;
        }
        text += '<br>回帰係数から関係の向きは読めますが、この分析だけで原因と結果は決められません。';
        english += '<br>Regression coefficients describe conditional relationships; this analysis alone does not establish cause and effect.';
        return bilingualHtml(text, english);
    },

    /**
     * マン・ホイットニーのU検定の解釈
     * @param {number} p - P値
     * @param {number} meanRank1 - 群1の平均順位
     * @param {number} meanRank2 - 群2の平均順位
     * @param {Array} groups - グループ名の配列
     * @param {number} r - 効果量 r
     * @returns {string} 解釈文
     */
    interpretMannWhitney(p, meanRank1, meanRank2, groups, r) {
        const pEval = this.evaluatePValue(p);
        let text = "";

        // 効果量の判定 (Cohen's criteria for r)
        let effectSizeText = "";
        let effectSizeTextEn = "";
        if (Math.abs(r) < 0.1) { effectSizeText = "ごく小さい"; effectSizeTextEn = 'negligible'; }
        else if (Math.abs(r) < 0.3) { effectSizeText = "小さい"; effectSizeTextEn = 'small'; }
        else if (Math.abs(r) < 0.5) { effectSizeText = "中程度"; effectSizeTextEn = 'medium'; }
        else { effectSizeText = "大きい"; effectSizeTextEn = 'large'; }

        const higherGroup = meanRank1 > meanRank2 ? groups[0] : groups[1];

        if (pEval.isSignificant) {
            text += `${groups[0]}と${groups[1]}では、順位の分布に<mark class="finding">統計上はっきりした違いがありました</mark> <span class="finding-stats">(${pEval.text})</span>。<br>`;
            text += `平均順位は<strong>${higherGroup}</strong>の方が高く、値も大きい傾向です。<br>`;
            text += `差の大きさ: <em>r</em> = ${r.toFixed(2)} [${effectSizeText}]`;
        } else {
            text += `${groups[0]}と${groups[1]}の順位の違いは、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(${pEval.text})</span>。<br>`;
            text += `平均順位: ${groups[0]} = ${meanRank1.toFixed(2)}, ${groups[1]} = ${meanRank2.toFixed(2)}。<br>`;
            text += `差の大きさ: <em>r</em> = ${r.toFixed(2)} [${effectSizeText}]。ただし、この結果だけで「同じ分布」とは決められません。`;
        }
        const english = pEval.isSignificant
            ? `The rank distributions of <strong>${groups[0]}</strong> and <strong>${groups[1]}</strong> <mark class="finding">differed statistically</mark> <span class="finding-stats">(${pEval.text})</span>.<br><strong>${higherGroup}</strong> had the higher mean rank and tended to have larger values.<br>Effect size: <em>r</em> = ${r.toFixed(2)} [${effectSizeTextEn}]`
            : `The rank-distribution difference between <strong>${groups[0]}</strong> and <strong>${groups[1]}</strong> was <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(${pEval.text})</span>.<br>Mean ranks: ${groups[0]} = ${meanRank1.toFixed(2)}, ${groups[1]} = ${meanRank2.toFixed(2)}.<br>Effect size: <em>r</em> = ${r.toFixed(2)} [${effectSizeTextEn}]. This result does not establish that the distributions are identical.`;
        return bilingualHtml(text, english);
    },

    /**
     * ウィルコクソンの符号付順位検定の解釈
     * @param {number} p - P値
     * @param {number} r - 効果量 r
     * @param {string} var1 - 変数1の名前
     * @param {string} var2 - 変数2の名前
     * @param {number} median1 - 変数1の中央値
     * @param {number} median2 - 変数2の中央値
     * @returns {string} 解釈文
     */
    interpretWilcoxonSignedRank(p, r, var1, var2, median1, median2) {
        const pEval = this.evaluatePValue(p);
        let text = "";

        let effectSizeText = "";
        let effectSizeTextEn = "";
        if (Math.abs(r) < 0.1) { effectSizeText = "ごく小さい"; effectSizeTextEn = 'negligible'; }
        else if (Math.abs(r) < 0.3) { effectSizeText = "小さい"; effectSizeTextEn = 'small'; }
        else if (Math.abs(r) < 0.5) { effectSizeText = "中程度"; effectSizeTextEn = 'medium'; }
        else { effectSizeText = "大きい"; effectSizeTextEn = 'large'; }

        if (pEval.isSignificant) {
            text += `「<strong>${var1}</strong>」と「<strong>${var2}</strong>」には、<mark class="finding">統計上はっきりした変化がありました</mark> <span class="finding-stats">(${pEval.text})</span>。<br>`;
            text += `中央値: ${var1} = ${median1.toFixed(2)}, ${var2} = ${median2.toFixed(2)}。<br>`;
            text += `変化の大きさ: <em>r</em> = ${r.toFixed(2)} [${effectSizeText}]`;
        } else {
            text += `「<strong>${var1}</strong>」と「<strong>${var2}</strong>」の変化は、<mark class="finding">今回のデータでは統計上はっきりしませんでした</mark> <span class="finding-stats">(${pEval.text})</span>。<br>`;
            text += `中央値: ${var1} = ${median1.toFixed(2)}, ${var2} = ${median2.toFixed(2)}。<br>`;
            text += `変化の大きさ: <em>r</em> = ${r.toFixed(2)} [${effectSizeText}]。ただし、この結果だけで「変化がない」とは決められません。`;
        }
        const english = pEval.isSignificant
            ? `<strong>${var1}</strong> and <strong>${var2}</strong> showed <mark class="finding">a statistically clear change</mark> <span class="finding-stats">(${pEval.text})</span>.<br>Medians: ${var1} = ${median1.toFixed(2)}, ${var2} = ${median2.toFixed(2)}.<br>Effect size: <em>r</em> = ${r.toFixed(2)} [${effectSizeTextEn}]`
            : `The change between <strong>${var1}</strong> and <strong>${var2}</strong> was <mark class="finding">not statistically clear in this sample</mark> <span class="finding-stats">(${pEval.text})</span>.<br>Medians: ${var1} = ${median1.toFixed(2)}, ${var2} = ${median2.toFixed(2)}.<br>Effect size: <em>r</em> = ${r.toFixed(2)} [${effectSizeTextEn}]. This result does not establish that there was no change.`;
        return bilingualHtml(text, english);
    }
};
