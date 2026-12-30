import { readCorrelation } from './reading.js';
import { escapeHtml, toNumericCell, renderDataOverview, createVariableSelector, createAnalysisButton, createPlotlyConfig, createVisualizationControls, getBottomTitleAnnotation, InterpretationHelper, generateAPATableHtml, getAcademicLayout, academicColors, wrapChartText } from '../utils.js';




/** Returns array of ranks (average rank for ties). */
function rankData(arr) {
    const n = arr.length;
    const indexed = arr.map((v, i) => ({ v, i }));
    indexed.sort((a, b) => a.v - b.v);
    const ranks = new Array(n);
    let r = 0;
    while (r < n) {
        let s = r;
        while (s + 1 < n && indexed[s + 1].v === indexed[s].v) s++;
        const avgRank = 0.5 * (r + s) + 1;
        for (let j = r; j <= s; j++) ranks[indexed[j].i] = avgRank;
        r = s + 1;
    }
    return ranks;
}

/**
 * 95% CI for correlation using Fisher z-transform.
 * z = 0.5*ln((1+r)/(1-r)), SE = 1/sqrt(n-3), CI = tanh(z ± 1.96*SE)
 * Returns { lower, upper } or { lower: NaN, upper: NaN } if n <= 3 or |r| >= 1.
 */
function fisherZCI(r, n) {
    if (n <= 3 || Math.abs(r) >= 1) return { lower: NaN, upper: NaN };
    const rClamp = Math.max(-0.9999, Math.min(0.9999, r));
    const z = 0.5 * Math.log((1 + rClamp) / (1 - rClamp));
    const se = 1 / Math.sqrt(n - 3);
    const margin = 1.96 * se;
    const tanh = (x) => (Math.exp(2 * x) - 1) / (Math.exp(2 * x) + 1);
    return { lower: tanh(z - margin), upper: tanh(z + margin) };
}

// For up to nine pairs, count two-sided permutations instead of using the
// continuous t approximation. Doubled centered ranks make ties and equality exact.
// The denominator of rho is constant for all permutations of the same ranks.
function exactSpearmanP(xRanks, yRanks, distributions) {
    const n = xRanks.length;
    const x = xRanks.map(r => 2 * r - (n + 1));
    const y = yRanks.map(r => 2 * r - (n + 1));
    const observed = Math.abs(x.reduce((sum, value, i) => sum + value * y[i], 0));
    x.sort((a, b) => a - b);
    y.sort((a, b) => a - b);
    const key = x.join(',') + '|' + y.join(',');
    if (!distributions.has(key)) {
        const counts = new Map();
        // Permute indices, including tied ranks with their proper multiplicity.
        function visit(i, used, sum) {
            if (i === n) {
                const score = Math.abs(sum);
                counts.set(score, (counts.get(score) || 0) + 1);
                return;
            }
            for (let j = 0; j < n; j++) {
                const bit = 1 << j;
                if (!(used & bit)) visit(i + 1, used | bit, sum + x[i] * y[j]);
            }
        }
        visit(0, 0, 0);
        distributions.set(key, counts);
    }
    let total = 0, extreme = 0;
    for (const [score, count] of distributions.get(key)) {
        total += count;
        if (score >= observed) extreme += count;
    }
    return extreme / total;
}

// 相関マトリックスの計算（ピアソン・スピアマン両方、95%信頼区間付き）
// options.useListwise === true のときは欠損がある行を除いた上で全変数に同じNで計算（因子分析・PCA用）
export function calculateCorrelationMatrix(variables, currentData, options = {}) {
    const rows = currentData.map(row => variables.map(name => toNumericCell(row[name])));
    const data = options.useListwise ? rows.filter(row => row.every(Number.isFinite)) : rows;
    const N = variables.length;
    // 計算できない係数・検定しない対角成分は 0（有意）と区別する。
    const emptyMatrix = () => Array.from({ length: N }, () => Array(N).fill(NaN));
    const matrix = emptyMatrix();
    const pValues = emptyMatrix();
    const matrixSpearman = emptyMatrix();
    const pValuesSpearman = emptyMatrix();
    const nValues = emptyMatrix();
    const ciLower = emptyMatrix();
    const ciUpper = emptyMatrix();
    const ciLowerSpearman = emptyMatrix();
    const ciUpperSpearman = emptyMatrix();

    const distributions = new Map();
    function setPair(i, j, x, y, coefficients, probabilities, lower, upper, ranked = false) {
        const raw = jStat.corrcoeff(x, y);
        if (!Number.isFinite(raw)) return;
        const r = Math.max(-1, Math.min(1, raw));
        const df = x.length - 2;
        const p = ranked && x.length <= 9
            ? exactSpearmanP(x, y, distributions)
            : Math.abs(r) === 1 ? 0 : 2 * jStat.studentt.cdf(-Math.abs(r) * Math.sqrt(df / (1 - r * r)), df);
        const ci = fisherZCI(r, x.length);
        coefficients[i][j] = coefficients[j][i] = r;
        probabilities[i][j] = probabilities[j][i] = p;
        lower[i][j] = lower[j][i] = ci.lower;
        upper[i][j] = upper[j][i] = ci.upper;
    }

    for (let i = 0; i < N; i++) {
        for (let j = i; j < N; j++) {
            const x = [];
            const y = [];
            for (const row of data) {
                if (!Number.isFinite(row[i]) || !Number.isFinite(row[j])) continue;
                x.push(row[i]);
                y.push(row[j]);
            }
            nValues[i][j] = nValues[j][i] = x.length;
            // 列全体では値に違いがあっても、両方に値がある行だけだと定数になる場合がある。
            if (x.length < 3 || !x.some(v => v !== x[0]) || !y.some(v => v !== y[0])) continue;
            if (i === j) {
                matrix[i][j] = matrixSpearman[i][j] = 1;
                continue;
            }
            setPair(i, j, x, y, matrix, pValues, ciLower, ciUpper);
            setPair(i, j, rankData(x), rankData(y), matrixSpearman, pValuesSpearman, ciLowerSpearman, ciUpperSpearman, true);
        }
    }
    return {
        matrix,
        pValues,
        matrixSpearman,
        pValuesSpearman,
        nValues,
        ciLower,
        ciUpper,
        ciLowerSpearman,
        ciUpperSpearman
    };
}

// 現在選択されている相関方法（ピアソン / スピアマン）
let currentCorrelationMethod = 'pearson';
// 直前の分析結果（方法切り替え時に再描画するため）
let lastCorrelationState = null;

function getActiveMatrixAndCI(matrixData) {
    if (currentCorrelationMethod === 'spearman') {
        return {
            matrix: matrixData.matrixSpearman,
            pValues: matrixData.pValuesSpearman,
            ciLower: matrixData.ciLowerSpearman,
            ciUpper: matrixData.ciUpperSpearman
        };
    }
    return {
        matrix: matrixData.matrix,
        pValues: matrixData.pValues,
        ciLower: matrixData.ciLower,
        ciUpper: matrixData.ciUpper
    };
}

function ensureMethodSelector() {
    const container = document.getElementById('correlation-method-selector');
    if (!container) return;
    const isSpearman = currentCorrelationMethod === 'spearman';
    container.innerHTML = `
        <label style="margin-right: 1rem; font-weight: bold;">相関の種類:</label>
        <label style="margin-right: 1rem;"><input type="radio" name="correlation-method" value="pearson" ${!isSpearman ? 'checked' : ''}> ピアソン（積率相関）</label>
        <label><input type="radio" name="correlation-method" value="spearman" ${isSpearman ? 'checked' : ''}> スピアマン（順位相関）</label>
    `;
    container.querySelectorAll('input[name="correlation-method"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            currentCorrelationMethod = radio.value;
            if (lastCorrelationState) {
                renderCorrelationByMethod(lastCorrelationState.selectedVars, lastCorrelationState.currentData, lastCorrelationState.matrixData);
            }
        });
    });
}

function renderCorrelationByMethod(selectedVars, currentData, matrixData) {
    const { matrix, pValues, ciLower, ciUpper } = getActiveMatrixAndCI(matrixData);
    const nValues = matrixData.nValues;
    const methodLabel = currentCorrelationMethod === 'spearman' ? 'スピアマン' : 'ピアソン';

    document.getElementById('analysis-results').dataset.usedColumns = JSON.stringify(selectedVars);
    const corrTableHtml = createCorrelationTable(selectedVars, matrix, pValues, nValues, ciLower, ciUpper, methodLabel);
    document.getElementById('correlation-table').innerHTML = corrTableHtml;
    renderCorrelationInterpretation(selectedVars, matrix, pValues, nValues);
    document.getElementById('analysis-results').style.display = 'block';

    plotHeatmap(selectedVars, matrix, methodLabel);
    plotScatterMatrix(selectedVars, currentData, { ...matrixData, matrix, pValues });

    const headersAPA = ["Variable", ...selectedVars.map((_, i) => `${i + 1}`)];
    const rowsAPA = selectedVars.map((varName, i) => {
        const row = [`${i + 1}. ${varName}`];
        for (let j = 0; j < selectedVars.length; j++) {
            if (j === i) {
                row.push('-');
            } else {
                let r = matrix[i][j];
                if (isNaN(r)) {
                    row.push('NaN');
                } else {
                    let rText = r.toFixed(2);
                    const p = pValues[i][j];
                    if (p < 0.01) rText += '**';
                    else if (p < 0.05) rText += '*';
                    else if (p < 0.1) rText += '†';
                    row.push(`${rText} (n = ${nValues[i][j]})`);
                }
            }
        }
        return row;
    });
    const noteAPA = `n = complete rows for each pair. Coefficients are rounded to two decimal places. †<em>p</em> < .10. *<em>p</em> < .05. **<em>p</em> < .01.`;
    document.getElementById('reporting-table-container-corr').innerHTML =
        generateAPATableHtml('corr-apa-table', `Table 1. ${methodLabel} Correlation Matrix`, headersAPA, rowsAPA, noteAPA);
    document.getElementById('correlation-method-selector')?.dispatchEvent(new CustomEvent('easystat:correlationresult', {
        detail: { methodKey: currentCorrelationMethod, vars: selectedVars, nValues }
    }));
    readCorrelation(currentData, selectedVars, currentCorrelationMethod === 'spearman', matrix[0][1], pValues[0][1]);
}

function renderCorrelationInterpretation(selectedVars, matrix, pValues, nValues) {
    // Interpretation Section
    let interpretationHtml = '<ul style="list-style-type: disc; padding-left: 1.5rem; line-height: 1.6;">';
    let significantCount = 0;

    for (let i = 0; i < selectedVars.length; i++) {
        for (let j = i + 1; j < selectedVars.length; j++) {
            const r = matrix[i][j];
            const p = pValues[i][j];
            const var1 = selectedVars[i];
            const var2 = selectedVars[j];

            if (!isNaN(r) && !isNaN(p)) {
                // Determine if we should show interpretation (e.g. only significant ones or strong trends)
                if (p < 0.05) {
                    significantCount++;
                    interpretationHtml += `<li style="margin-bottom: 0.5rem;">${InterpretationHelper.interpretCorrelation(r, p, var1, var2, nValues[i][j], currentCorrelationMethod)}</li>`;
                }
            }
        }
    }
    interpretationHtml += '</ul>';
    if (significantCount === 0) {
        interpretationHtml = '<p>選んだ変数の組み合わせでは、統計上はっきりした相関は見つかりませんでした。これは「無関係」と決める結果ではありません。相関係数の大きさと散布図も見ます。相関だけで原因と結果は決められません。</p>';
    }

    // Add Interpretation Area
    const resultsContainer = document.getElementById('analysis-results');
    let interpSection = document.getElementById('correlation-interpretation');
    if (!interpSection) {
        interpSection = document.createElement('div');
        interpSection.id = 'correlation-interpretation';
        interpSection.style.background = 'white';
        interpSection.style.padding = '1.5rem';
        interpSection.style.borderRadius = '8px';
        interpSection.style.boxShadow = '0 2px 4px rgba(0,0,0,0.1)';
        interpSection.style.marginBottom = '2rem';
        interpSection.innerHTML = `
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-comment-dots"></i> 結果の解釈
            </h4>
            <div id="interpretation-content"></div>
        `;
        // Insert after table container (first element in resultsContainer)
        const firstChild = resultsContainer.firstElementChild;
        if (firstChild) resultsContainer.insertBefore(interpSection, firstChild.nextElementSibling);
        else resultsContainer.appendChild(interpSection);
    }
    document.getElementById('interpretation-content').innerHTML = interpretationHtml;
}

// 相関分析の実行
function runCorrelationAnalysis(currentData) {
    const varsSelect = document.getElementById('correlation-vars');
    const selectedVars = varsSelect ? Array.from(varsSelect.selectedOptions).map(o => o.value) : [];

    lastCorrelationState = null;
    document.getElementById('analysis-results').style.display = 'none';
    if (selectedVars.length < 2) {
        alert('少なくとも2つの変数を選択してください。');
        return;
    }

    const matrixData = calculateCorrelationMatrix(selectedVars, currentData);
    const invalidColumns = selectedVars.filter((_, i) => !Number.isFinite(matrixData.matrix[i][i]));
    if (invalidColumns.length > 0) {
        alert(`相関係数を計算できない変数があります（有効値3件未満、または分散0）: ${invalidColumns.join(', ')}`);
        return;
    }

    const insufficientPairs = [];
    const undefinedPairs = [];
    for (let i = 0; i < selectedVars.length; i++) {
        for (let j = i + 1; j < selectedVars.length; j++) {
            const pair = `${selectedVars[i]} × ${selectedVars[j]}`;
            if (matrixData.nValues[i][j] < 3) insufficientPairs.push(pair);
            else if (!Number.isFinite(matrixData.matrix[i][j]) || !Number.isFinite(matrixData.matrixSpearman[i][j])) {
                undefinedPairs.push(pair);
            }
        }
    }
    if (insufficientPairs.length > 0) {
        alert(`同時に有効なデータが3件未満の組み合わせがあります: ${insufficientPairs.join(', ')}`);
        return;
    }
    if (undefinedPairs.length > 0) {
        alert(`両方に値がある行では相関係数を計算できません。すべて同じ値の列（分散0）や、極端に大きな値がないか確認してください。対象: ${undefinedPairs.join(', ')}`);
        return;
    }

    lastCorrelationState = { matrixData, selectedVars, currentData };
    ensureMethodSelector();
    renderCorrelationByMethod(selectedVars, currentData, matrixData);

    const controlsContainer = document.getElementById('visualization-controls-container');
    controlsContainer.innerHTML = '';
    const { axisControl, titleControl } = createVisualizationControls(controlsContainer);

    if (axisControl && titleControl) {
        const updatePlots = () => {
            const active = getActiveMatrixAndCI(matrixData);
            plotHeatmap(selectedVars, active.matrix, currentCorrelationMethod === 'spearman' ? 'スピアマン' : 'ピアソン');
            plotScatterMatrix(selectedVars, currentData, { ...matrixData, matrix: active.matrix, pValues: active.pValues });
        };
        axisControl.addEventListener('change', updatePlots);
        titleControl.addEventListener('change', updatePlots);
    }
}

function createCorrelationTable(variables, matrix, pValues, nValues, ciLower, ciUpper, methodLabel) {
    const ciLowerArr = ciLower || [];
    const ciUpperArr = ciUpper || [];
    const label = methodLabel ? `${methodLabel} ` : '';
    const roundsToOne = matrix.some((row, i) => row.some((r, j) =>
        i !== j && Math.abs(r) < 1 && Math.abs(r).toFixed(3) === '1.000'));

    let html = `
        <div class="table-container">
            <table class="table">
                <thead>
                    <tr>
                        <th>変数</th>
                        ${variables.map(v => `<th>${escapeHtml(v)}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
    `;

    variables.forEach((rowVar, i) => {
        html += `<tr><td><strong>${escapeHtml(rowVar)}</strong></td>`;
        variables.forEach((colVar, j) => {
            const r = matrix[i][j];
            const p = pValues[i][j];
            const low = ciLowerArr[i] && ciLowerArr[i][j];
            const high = ciUpperArr[i] && ciUpperArr[i][j];
            const hasCI = typeof low === 'number' && typeof high === 'number' && !isNaN(low) && !isNaN(high);
            let style = '';
            if (!isNaN(r)) {
                if (Math.abs(r) > 0.7) style = 'background: rgba(30, 144, 255, 0.2); font-weight: bold;';
                else if (Math.abs(r) > 0.4) style = 'background: rgba(30, 144, 255, 0.1);';
            }

            let sig = '';
            if (p < 0.01) sig = '**';
            else if (p < 0.05) sig = '*';
            else if (p < 0.1) sig = '†';

            let cell = isNaN(r) ? '-' : `${r.toFixed(3)}${sig}`;
            if (hasCI && i !== j) {
                cell += `<br><span style="font-size: 0.85em; color: #64748b;">95%CI [${low.toFixed(3)}, ${high.toFixed(3)}]</span>`;
            }
            if (i !== j) cell += `<br><small>n = ${nValues[i][j]}</small>`;
            html += `<td style="${style}">${cell}</td>`;
        });
        html += '</tr>';
    });

    html += `</tbody></table></div>
        ${roundsToOne ? '<p>四捨五入で絶対値が 1.000 になった係数があります。散布図で点の並びや外れ値を確認しましょう。</p>' : ''}
        <p style="font-size: 0.9em; text-align: right; margin-top: 0.5rem;">${label}相関係数・95%信頼区間（Fisher z変換による近似）。n は両方に値のある行数です。p&lt;0.1† p&lt;0.05* p&lt;0.01**</p>
    `;

    html += `
        <div style="margin-top: 2rem; background: #f8fafc; padding: 1.5rem; border-radius: 8px; border-left: 4px solid #1e90ff;">
            <h5 style="color: #1e90ff; margin-bottom: 1rem; font-weight: bold;">
                <i class="fas fa-info-circle"></i> 相関係数の解釈
            </h5>
            <ul style="list-style: none; padding: 0;">
                <li style="margin-bottom: 0.5rem;"><strong>0.7 〜 1.0</strong>: 強い正の相関</li>
                <li style="margin-bottom: 0.5rem;"><strong>0.4 〜 0.7</strong>: 中程度の正の相関</li>
                <li style="margin-bottom: 0.5rem;"><strong>0.2 〜 0.4</strong>: 弱い正の相関</li>
                <li style="margin-bottom: 0.5rem;"><strong>-0.2 〜 0.2</strong>: ほとんど相関なし</li>
                <li style="margin-bottom: 0.5rem;"><strong>-0.4 〜 -0.2</strong>: 弱い負の相関</li>
                <li style="margin-bottom: 0.5rem;"><strong>-0.7 〜 -0.4</strong>: 中程度の負の相関</li>
                <li style="margin-bottom: 0.5rem;"><strong>-1.0 〜 -0.7</strong>: 強い負の相関</li>
                <li style="margin-top: 1rem; border-top: 1px solid #e2e8f0; padding-top: 1rem;">
                    ${methodLabel === 'スピアマン' ? '<p>スピアマンの両側p値は、有効な組が9件以下なら全順列、10件以上ならt分布による近似で求めます。</p>' : ''}
                    「*」「**」などの記号は統計的有意性を示します。<br>
                    <strong>**</strong>: 1%水準で有意 (p < 0.01)<br>
                    <strong>*</strong>: 5%水準で有意 (p < 0.05)<br>
                    <strong>†</strong>: 10%水準で有意傾向 (p < 0.1)
                </li>
            </ul>
        </div>
    `;

    return html;
}

// Long questions need room outside the square cells. Preserve the original
// names for the calculation, hover labels and data exports.
function matrixLabels(id, variables) {
    const plot = document.getElementById(id);
    document.getElementById(`${id}-key`)?.remove();
    if (variables.every(name => name.length <= 10)) return variables;
    const key = document.createElement('ol');
    key.id = `${id}-key`;
    key.className = 'plot-key';
    key.dataset.localOnly = '';
    key.dataset.i18nIgnore = '';
    for (const name of variables) {
        const item = document.createElement('li');
        item.textContent = name;
        key.append(item);
    }
    plot.before(key);
    return variables.map((_, i) => `[${i+1}]`);
}

function plotHeatmap(variables, matrix, methodLabel) {
    const labels = matrixLabels('correlation-heatmap', variables);
    const barTitle = methodLabel ? `${methodLabel}相関係数` : '相関係数';
    const n = variables.length;
    const data = [{
        z: matrix,
        text: matrix.map(row => row.map(value => Number.isFinite(value) ? value.toFixed(2) : '-')),
        texttemplate: '%{text}',
        textfont: { size: Math.max(10, Math.min(15, 18 - n)) },
        x: variables,
        y: variables,
        type: 'heatmap',
        colorscale: academicColors.divergingScale,
        zmin: -1,
        zmax: 1,
        showscale: true,
        colorbar: {
            title: barTitle,
            titleside: 'right',
            thickness: 15,
            len: 0.8
        }
    }];

    // 変数の数に応じてサイズを動的に調整
    const baseCellSize = 80; // 基本セルサイズ
    const minSize = 450;
    const maxSize = 900;
    const calculatedSize = Math.max(minSize, Math.min(maxSize, n * baseCellSize + 200));

    const layout = getAcademicLayout({
        title: '',
        height: calculatedSize,
        width: calculatedSize + 100, // カラーバー分の余白
        // Adjust margins to prevent long labels from being cut off
        margin: { l: 64, r: 30, b: 120, t: 46 },
        xaxis: {
            type: 'category', automargin: true,
            tickangle: labels === variables ? -45 : 0, // Rotate x-axis labels to prevent overlap
            tickfont: { size: Math.max(10, 14 - Math.floor(n / 3)) }
        },
        yaxis: {
            type: 'category', autorange: 'reversed', automargin: true,
            tickfont: { size: Math.max(10, 14 - Math.floor(n / 3)) }
        },
        annotations: []
    });

    if (labels !== variables) {
        for (const axis of [layout.xaxis, layout.yaxis]) {
            Object.assign(axis, { tickmode: 'array', tickvals: variables.map((_,i) => i), ticktext: labels });
        }
    }
    // 軸ラベルとタイトルの表示切り替え
    const axisControl = document.getElementById('show-axis-labels');
    const titleControl = document.getElementById('show-graph-title');
    const showAxisLabels = axisControl?.checked ?? true;
    const showGraphTitle = titleControl?.checked ?? true;

    if (!showAxisLabels) {
        layout.xaxis.title = '';
        layout.xaxis.showticklabels = false;
        layout.yaxis.title = '';
        layout.yaxis.showticklabels = false;
    }

    if (showGraphTitle) {
        const bottomTitle = getBottomTitleAnnotation('相関ヒートマップ');
        if (bottomTitle) layout.annotations.push(bottomTitle);
    }

    Plotly.newPlot('correlation-heatmap', data, layout, createPlotlyConfig('相関ヒートマップ', variables));
}

function plotScatterMatrix(variables, currentData, matrixData) {
    // Preserve row positions until each pair has been matched.
    const columns = new Map(variables.map(name => [name, currentData.map(row => {
        const value = toNumericCell(row[name]);
        return Number.isFinite(value) ? value : null;
    })]));
    const n = variables.length;

    // 相関行列の計算（テキスト表示用）
    const { matrix, pValues } = matrixData;

    const traces = [];
    const width = Math.max(700, 280 * n);
    const height = Math.max(700, 280 * n);

    // The labels are paper annotations, so Plotly does not reserve space for them.
    // Keep units on a separate line and limit the gutter on narrow screens.
    const labelFont = { size: 12, weight: 'bold' };
    const tickSpace = 34;
    const maxLabelWidth = 84;
    const labels = matrixLabels('scatter-matrix', variables);
    const rowLabels = labels.map(name =>
        wrapChartText(name.replace(/(.)(（[^（）]+）|\([^()]+\))$/u, '$1<br>$2'), maxLabelWidth, labelFont)
    );
    const lines = rowLabels.flatMap(label => label.split('<br>'));
    const labelWidth = Math.min(maxLabelWidth, Math.max(36, ...lines.map(line => line.length * labelFont.size)));

    // 散布図行列は動的に xaxis1〜xaxisN*N を生成するため、
    // getAcademicLayout() のベース xaxis/yaxis を除外し、font等のみ適用
    const baseLayout = getAcademicLayout({
        title: '',
        height: height,
        width: width,
        showlegend: false,
        // 最下行の横軸ラベルと変数名の両方を表示するため下余白を確保
        margin: { l: tickSpace + labelWidth + 14, r: 20, t: 40, b: 120 },
        annotations: []
    });
    // ベースの xaxis/yaxis を削除（個別セルの軸設定と干渉するため）
    delete baseLayout.xaxis;
    delete baseLayout.yaxis;
    const layout = baseLayout;

    // ドメイン計算 (目盛りラベル表示のためギャップ拡大)
    const gap = Math.min(0.07, 0.25 / n);
    const size = (1 - (n - 1) * gap) / n;

    // グリッド作成用のループ
    for (let i = 0; i < n; i++) { // 行 (Y軸に対応)
        for (let j = 0; j < n; j++) { // 列 (X軸に対応)

            // 軸のID生成
            const xaxis = `x${i * n + j + 1}`;
            const yaxis = `y${i * n + j + 1}`;

            const varRow = variables[i]; // Y variable
            const varCol = variables[j]; // X variable

            const xDomainStart = j * (size + gap);
            const xDomainEnd = xDomainStart + size;
            const yDomainStart = 1 - (i + 1) * (size + gap) + gap; // 上から配置
            const yDomainEnd = yDomainStart + size;

            const showXTicks = (i === n - 1); // 最下行のみ横軸目盛り表示
            const showYTicks = (j === 0);    // 最左列のみ縦軸目盛り表示

            // トレースの 'x1' は layout の 'xaxis1' に対応する
            const axisNum = i * n + j + 1;
            const xAxisKey = `xaxis${axisNum}`;
            const yAxisKey = `yaxis${axisNum}`;

            layout[xAxisKey] = {
                domain: [xDomainStart, xDomainEnd],
                anchor: `y${axisNum}`,
                showgrid: false,
                zeroline: false,
                showticklabels: showXTicks,
                tickfont: { size: 11, color: '#404040' },
                nticks: 5,
                ticks: showXTicks ? 'outside' : '',
                side: 'bottom',
                title: { text: '' }
            };

            layout[yAxisKey] = {
                domain: [yDomainStart, yDomainEnd],
                anchor: `x${axisNum}`,
                showgrid: false,
                zeroline: false,
                showticklabels: showYTicks,
                tickfont: { size: 11, color: '#404040' },
                nticks: 5,
                ticks: showYTicks ? 'outside' : '',
                side: 'left',
                title: { text: '' }
            };

            // トレース追加
            if (i === j) {
                // Histograms describe individual columns, even when fewer
                // rows contribute to a scatterplot. Keep that distinction on export.
                const values = columns.get(varRow).filter(Number.isFinite);
                if (matrixData.nValues[i].some((count, k) => k !== i && count !== values.length)) {
                    layout.annotations.push({
                        text: `n = ${values.length}`, xref: 'paper', yref: 'paper',
                        x: (xDomainStart + xDomainEnd) / 2, y: yDomainEnd,
                        xanchor: 'center', yanchor: 'bottom', showarrow: false,
                        font: { size: 11, color: '#374151' }
                    });
                }
                traces.push({
                    x: values,
                    type: 'histogram',
                    xaxis: xaxis,
                    yaxis: yaxis,
                    marker: { color: academicColors.barFill, line: { color: academicColors.barLine, width: 1 } },
                    showlegend: false
                });
            } else if (i < j) {
                // 右上：相関係数テキスト
                const r = matrix[i][j];
                const p = pValues[i][j];
                let sig = '';
                if (p < 0.01) sig = '**';
                else if (p < 0.05) sig = '*';
                else if (p < 0.1) sig = '†';

                const absCorr = Math.abs(r);
                let textColor = 'black';
                let weight = 'normal';
                if (absCorr >= 0.7) { textColor = academicColors.accent; weight = 'bold'; }
                else if (absCorr >= 0.4) { textColor = academicColors.secondary; }

                traces.push({
                    x: [0.5],
                    y: [0.5],
                    text: [Number.isFinite(r) ? `${r.toFixed(3)}${sig}<br>n = ${matrixData.nValues[i][j]}` : '-'],
                    mode: 'text',
                    xaxis: xaxis,
                    yaxis: yaxis,
                    type: 'scatter',
                    textfont: {
                        size: Math.max(10, Math.min(15, 17 - n)),
                        color: textColor,
                        weight: weight
                    },
                    hoverinfo: 'none'
                });

                // テキスト表示用の軸設定（範囲固定）
                const txtAxisNum = i * n + j + 1;
                const txtXKey = `xaxis${txtAxisNum}`;
                const txtYKey = `yaxis${txtAxisNum}`;
                layout[txtXKey].range = [0, 1];
                layout[txtXKey].showticklabels = false;
                layout[txtYKey].range = [0, 1];
                layout[txtYKey].showticklabels = false;

            } else {
                // Keep only complete pairs, so the accessible point counts match the table.
                const x = columns.get(varCol);
                const y = columns.get(varRow);
                const complete = matrixData.nValues[i][j] === currentData.length;
                const keep = (_, k) => x[k] !== null && y[k] !== null;
                traces.push({
                    x: complete ? x : x.filter(keep),
                    y: complete ? y : y.filter(keep),
                    mode: 'markers',
                    type: 'scatter',
                    xaxis: xaxis,
                    yaxis: yaxis,
                    marker: {
                        size: matrixData.nValues[i][j] <= 60 ? 7 : 4,
                        color: academicColors.primary,
                        opacity: 0.6
                    },
                    hovertemplate: `${varCol}: %{x}<br>${varRow}: %{y}<extra></extra>`
                });
            }
        }
    }

    // アノテーションによる軸ラベルの追加
    for (let k = 0; k < n; k++) {
        // X col labels (variable[k])
        const xStart = k * (size + gap);
        const xCenter = xStart + size / 2;

        // Y row labels (variable[k])
        const yStart = 1 - (k + 1) * (size + gap) + gap;
        const yCenter = yStart + size / 2;

        // X-axis Label (Bottom)
        layout.annotations.push({
            text: labels[k],
            xref: 'paper', yref: 'paper',
            x: xCenter, y: 0, yshift: -26,
            _annotationType: 'matrixX',
            xanchor: 'center', yanchor: 'top',
            showarrow: false,
            font: { size: 12, weight: 'bold' }
        });

        // Y-axis Label (Left)
        layout.annotations.push({
            text: rowLabels[k],
            xref: 'paper', yref: 'paper',
            x: 0, xshift: -tickSpace, y: yCenter,
            _annotationType: 'matrixY',
            xanchor: 'right', yanchor: 'middle',
            showarrow: false,
            font: labelFont
        });
    }

    // 軸ラベルとタイトルの表示切り替え
    const axisControl = document.getElementById('show-axis-labels');
    const titleControl = document.getElementById('show-graph-title');
    const showAxisLabels = axisControl?.checked ?? true;
    const showGraphTitle = titleControl?.checked ?? true;

    if (!showAxisLabels) {
        layout.annotations.forEach(annotation => { annotation.visible = false; });
    }

    if (showGraphTitle) {
        const bottomTitle = getBottomTitleAnnotation('散布図行列（対角:ヒストグラム, 右上:相関係数, 左下:散布図）');
        if (bottomTitle) layout.annotations.push(bottomTitle);
    }

    Plotly.newPlot('scatter-matrix', traces, layout, createPlotlyConfig('散布図行列', variables));
}

export function render(container, currentData, characteristics) {
    currentCorrelationMethod = 'pearson';
    lastCorrelationState = null;
    const { numericColumns } = characteristics;

    container.innerHTML = String.raw`
        <div class="correlation-container">
            <div class="analysis-title">
                <h3>相関分析</h3>
                <p>数値の列を2つ以上選び、片方が大きいほど、もう片方も大きくなるか、小さくなるかを調べます。</p>
            </div>

            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note">
                        <strong><i class="fas fa-lightbulb"></i> 相関分析 (Correlation Analysis) とは？</strong>
                        <p>2つの数値の関係を調べます。ピアソンでは値の直線的な関係を、スピアマンでは順位を使って単調な関係を調べます。</p>
                    </div>
                    <h4>どういう時に使うの？</h4>
                    <ul>
                        <li><i class="fas fa-check"></i> 「勉強時間」と「テストの点数」に関係があるか調べたいとき</li>
                        <li><i class="fas fa-check"></i> 「最高気温」と「アイスクリームの売上」に関係があるか調べたいとき</li>
                    </ul>
                    <h4>結果の読み方</h4>
                    <ul>
                        <li>相関係数は −1 から +1 の範囲で、正なら一方が増えると他方も増え、負なら他方は減る傾向を示します。</li>
                        <li>0に近くても、U字型などの関係は残ることがあります。散布図で点の並びと外れ値を確認しましょう。</li>
                        <li>相関だけで原因と結果は判断できません。対角線は同じ変数どうしなので、有意性の検定はしません。</li>
                    </ul>
                </div>
            </div>

            <!-- ロジック詳説 -->
            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-code"></i> 分析ロジック・計算式詳説 (専門家向け)</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note" style="background: #f1f8ff; border-left: 5px solid #0366d6;">
                        <strong><i class="fas fa-check-circle"></i> 実装ロジックの検証</strong>
                        <ul>
                            <li><strong>ピアソン:</strong> 積率相関係数 \( r = \frac{\sum(x - \bar{x})(y - \bar{y})}{\sqrt{\sum(x-\bar{x})^2 \sum(y-\bar{y})^2}} \)。無相関検定: \( t = \frac{r\sqrt{n-2}}{\sqrt{1-r^2}} \) (df = n-2)。</li>
                            <li><strong>スピアマン:</strong> 順位相関。データを順位に変換し、同じ値には平均順位を使い、順位についてピアソン r を計算。p値と信頼区間は近似です。</li>
                            <li><strong>95%信頼区間:</strong> Fisher z 変換。\( z = 0.5\ln\frac{1+r}{1-r} \), \( \mathrm{SE} = 1/\sqrt{n-3} \), CI = \( \tanh(z \pm 1.96\,\mathrm{SE}) \)。</li>
                            <li>※ ペアワイズ削除（各変数ペアごとに欠損値を除外）を適用しています。</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div id="corr-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                
                <div id="correlation-vars-container" style="margin-bottom: 1.5rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>

                <div id="run-correlation-btn-container"></div>
            </div>

            <div id="analysis-results" style="display: none;">
                <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                    <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                        <i class="fas fa-table"></i> 相関行列
                    </h4>
                    <div id="correlation-method-selector" style="margin-bottom: 1rem;"></div>
                    <p>散布図では、表の n と同じ行を使います。対角のヒストグラムは列ごとの集計です。</p>
                    <div id="correlation-table"></div>
                    <div style="margin-top: 1.5rem;">
                       <h5 style="font-size: 1.1rem; color: #4b5563; margin-bottom: 0.5rem;"><i class="fas fa-file-alt"></i> 論文報告用テーブル (APAスタイル風)</h5>
                       <div id="reporting-table-container-corr"></div>
                    </div>
                </div>

                <div style="background: white; padding: 1rem; border-radius: 8px; margin-bottom: 2rem; box-shadow: 0 2px 4px rgba(0,0,0,0.1); display: flex; justify-content: flex-end;">
                     <div id="visualization-controls-container"></div>
                </div>

                <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                    <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                        <i class="fas fa-th"></i> ヒートマップ
                    </h4>
                    <div id="correlation-heatmap"></div>
                </div>

                <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                    <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                        <i class="fas fa-grip-horizontal"></i> 散布図行列
                    </h4>
                    <div id="scatter-matrix"></div>
                </div>
            </div>
        </div>
    `;

    renderDataOverview('#corr-data-overview', currentData, characteristics, { initiallyCollapsed: true });



    createVariableSelector('correlation-vars-container', numericColumns, 'correlation-vars', {
        label: '<i class="fas fa-check-square"></i> 分析する変数を選択:',
        multiple: true,
        placeholder: '変数を選択...'
    });

    const results = container.querySelector('#analysis-results');
    container.querySelector('#correlation-vars').addEventListener('change', () => {
        if (!lastCorrelationState && !results.dataset.usedColumns) return;
        lastCorrelationState = null;
        results.style.display = 'none';
        delete results.dataset.usedColumns;
        results.querySelectorAll('#correlation-table, #reporting-table-container-corr, #interpretation-content, #visualization-controls-container')
            .forEach(el => el.replaceChildren());
        results.querySelectorAll('.plot-key').forEach(key => key.remove());
        results.querySelectorAll('#correlation-heatmap, #scatter-matrix').forEach(el => {
            Plotly.purge(el);
            el.replaceChildren();
        });
        results.querySelector('.result-beginner-explanation')?.remove();
        results.dispatchEvent(new CustomEvent('easystat:discard-result', { bubbles: true }));
    });
    createAnalysisButton('run-correlation-btn-container', '相関分析を実行', () => runCorrelationAnalysis(currentData), { id: 'run-correlation-btn' });
}
