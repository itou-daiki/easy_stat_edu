/**
 * @fileoverview 時系列データ分析
 * @module time_series
 * @description 時系列データの可視化と移動平均計算
 */

import { bilingualHtml, createVariableSelector, createAnalysisButton, showError, createPlotlyConfig, createVisualizationControls, renderDataOverview, getAcademicLayout, academicColors } from '../utils.js';

/**
 * 時系列分析UIをレンダリング
 * @param {HTMLElement} container - レンダリング先コンテナ
 * @param {Array<Object>} data - 分析対象データ
 * @param {Object} characteristics - データ特性
 */
export function render(container, data, characteristics) {
    container.innerHTML = String.raw`
        <div class="time-series-container">
            <div style="background: #1e90ff; color: white; padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                <h3 style="margin: 0; font-size: 1.5rem; font-weight: bold;">
                    <i class="fas fa-chart-line"></i> 時系列データ分析
                </h3>
                <p style="margin: 0.5rem 0 0 0; opacity: 0.9;">時間の経過とともに変化するデータを分析します</p>
            </div>

            <!-- 分析の概要・方法 -->
            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note-section">
                        <h4><i class="fas fa-chart-line"></i> 分析のアプローチ</h4>
                        <p>「売上の推移」や「株価の変動」など、流れを見るのに適しています。<strong>移動平均</strong>を使ってギザギザしたグラフを滑らかにしたり、<strong>自己相関</strong>を使って「周期性（季節性）」を見つけることができます。</p>
                        <ul>
                            <li><strong>移動平均 (Moving Average):</strong> 短期的な変動（ノイズ）を平滑化し、長期的なトレンドを可視化します。</li>
                            <li><strong>自己相関 (Autocorrelation):</strong> 過去のデータと現在のデータの相関を調べ、周期性や季節性を発見します。</li>
                        </ul>
                    </div>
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
                            <li><strong>移動平均 (SMA):</strong> 単純移動平均 \( \frac{1}{k} \sum_{i=0}^{k-1} x_{t-i} \)</li>
                            <li><strong>自己相関 (ACF):</strong>
                                \( r_k = \frac{\sum (x_t - \bar{x})(x_{t+k} - \bar{x})}{\sum (x_t - \bar{x})^2} \)
                            </li>
                            <li>※ 定常性の検定（ADF検定など）は実装されていません。視覚的確認を目的としています。</li>
                        </ul>
                    </div>
                </div>
            </div>

            <!-- データ概要 -->
            <div id="time_series-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <!-- 分析設定 -->
            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">

                <div class="row">
                    <div class="col-md-6" style="margin-bottom: 1rem;">
                        <div id="time-var-container" style="background: #fafbfc; padding: 1rem; border-radius: 8px; height: 100%;"></div>
                    </div>
                    <div class="col-md-6" style="margin-bottom: 1rem;">
                        <div id="value-var-container" style="background: #fafbfc; padding: 1rem; border-radius: 8px; height: 100%;"></div>
                    </div>
                </div>

                <div style="margin-top: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;">
                    <label style="font-weight: bold; color: #2d3748; display: block; margin-bottom: 0.5rem;">
                        <i class="fas fa-sliders-h"></i> 設定:
                    </label>
                    <div style="display: flex; align-items: center; gap: 1rem;">
                        <label>移動平均区間 (Window): <input type="number" id="ma-window" value="5" min="2" max="100" style="padding: 0.25rem; border-radius: 4px; border: 1px solid #ddd; width: 60px;"></label>
                    </div>
                </div>

                <div id="run-btn-container" style="margin-top: 1.5rem;"></div>
            </div>

            <div id="ts-results-section" style="display: none;">
                <div id="ts-plot-section"></div>
                <div id="ts-acf-section" style="margin-top: 2rem;"></div>
                <div id="ts-interpretation" style="margin-top: 2rem; background: white; padding: 1.5rem; border-radius: 8px; border-left: 5px solid #1e90ff; box-shadow: 0 2px 4px rgba(0,0,0,0.1);"></div>
            </div>
        </div>
    `;

    const { numericColumns, categoricalColumns, textColumns } = characteristics;
    // Time variable can be anything, but usually date/time strings or numbers
    const potentialTimeVars = [...textColumns, ...numericColumns];

    createVariableSelector('time-var-container', potentialTimeVars, 'time-var', {
        label: '<i class="far fa-clock"></i> 時間変数 (任意):',
        placeholder: '選択しない (行番号を使用)',
        multiple: false
    });

    createVariableSelector('value-var-container', numericColumns, 'value-var', {
        label: '<i class="fas fa-chart-bar"></i> 値変数 (必須):',
        placeholder: '分析する数値変数を選択...',
        multiple: false
    });

    createAnalysisButton('run-btn-container', '分析を実行', () => runTimeSeriesAnalysis(data), { id: 'run-ts-btn' });

    // データ概要の表示
    renderDataOverview('#time_series-data-overview', data, characteristics, { initiallyCollapsed: true });
}

function runTimeSeriesAnalysis(data) {
    const timeVar = document.getElementById('time-var').value;
    const valueVar = document.getElementById('value-var').value;
    const maWindow = parseInt(document.getElementById('ma-window').value, 10);

    if (!valueVar) {
        showError('値変数を指定してください。');
        return;
    }

    if (isNaN(maWindow) || maWindow < 2) {
        showError('移動平均区間は2以上の整数を指定してください。');
        return;
    }

    const resultsSection = document.getElementById('ts-results-section');
    resultsSection.style.display = 'block';

    // Data Preparation
    const seriesData = data.map((row, index) => {
        return {
            t: timeVar ? row[timeVar] : index + 1,
            y: parseFloat(row[valueVar])
        };
    }).filter(d => !isNaN(d.y)); // Remove NaNs

    if (seriesData.length < maWindow) {
        showError(`データの数(${seriesData.length})が移動平均区間(${maWindow})より少ないため計算できません。`);
        return;
    }

    // Calculations
    const yValues = seriesData.map(d => d.y);
    const tValues = seriesData.map(d => d.t);

    // Simple Moving Average
    const sma = calculateSMA(yValues, maWindow);

    // Autocorrelation (ACF)
    const acfLags = Math.min(20, Math.floor(yValues.length / 2));
    const acf = calculateACF(yValues, acfLags);

    // Rendering
    renderTimeSeriesPlot(tValues, yValues, sma, maWindow, valueVar);
    renderACFPlot(acf, acfLags, yValues.length);
    renderInterpretation(acf, maWindow, valueVar);
}

function calculateSMA(data, window) {
    let sma = [];
    for (let i = 0; i < data.length; i++) {
        if (i < window - 1) {
            sma.push(null); // Not enough data
            continue;
        }
        const slice = data.slice(i - window + 1, i + 1);
        const avg = slice.reduce((a, b) => a + b, 0) / window;
        sma.push(avg);
    }
    return sma;
}

function calculateACF(data, maxLag) {
    const n = data.length;
    const mean = data.reduce((a, b) => a + b, 0) / n;
    const variance = data.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n;

    if (variance === 0) {
        const result = new Array(maxLag + 1).fill(0);
        result[0] = 1;
        return result;
    }

    let acf = [];
    for (let lag = 0; lag <= maxLag; lag++) {
        let cov = 0;
        for (let i = 0; i < n - lag; i++) {
            cov += (data[i] - mean) * (data[i + lag] - mean);
        }
        acf.push((cov / n) / variance);
    }
    return acf;
}

function renderTimeSeriesPlot(t, y, sma, window, label) {
    const traceOriginal = {
        x: t, y: y,
        mode: 'lines+markers',
        name: '実測値',
        line: { color: academicColors.secondary, width: 2 },
        marker: { color: academicColors.neutral, size: 4 }
    };

    const traceSMA = {
        x: t, y: sma,
        mode: 'lines',
        name: `${window}項移動平均`,
        line: { color: academicColors.primary, width: 3 }
    };

    const layout = getAcademicLayout({
        title: { text: `<b>${label} の推移と傾向</b>`, font: { size: 18 }, pad: { b: 46 } },
        legend: { orientation: 'h', x: 0.5, xanchor: 'center', y: 1.02, yanchor: 'bottom', font: { size: 11 } },
        margin: { t: 88, l: 65, b: 68, r: 18 },
        xaxis: { title: '時間 / 順序' },
        yaxis: { title: label }
    });

    Plotly.newPlot('ts-plot-section', [traceOriginal, traceSMA], layout, createPlotlyConfig('時系列分析_推移', [label]));
}

function renderACFPlot(acf, maxLag, n) {
    const lags = Array.from({ length: maxLag + 1 }, (_, i) => i);

    // 95% Confidence Interval: ±1.96 / sqrt(N)
    const ci = 1.96 / Math.sqrt(n);

    const trace = {
        x: lags,
        y: acf,
        type: 'bar',
        texttemplate: '%{y:.2f}',
        textangle: -90,
        textposition: 'outside',
        textfont: { size: 10 },
        marker: { color: academicColors.barFill, line: { color: academicColors.barLine, width: 1 } },
        name: '自己相関'
    };

    const layout = getAcademicLayout({
        title: { text: '自己相関関数 (ACF)', font: { size: 17 } },
        xaxis: { title: 'ラグ (Lag)' },
        yaxis: { title: '自己相関係数', range: [-1.36, 1.36] },
        uniformtext: { minsize: 9, mode: 'show' },
        margin: { t: 50, l: 60, b: 65, r: 16 },
        shapes: [
            // Zero line
            { type: 'line', x0: 0, x1: maxLag, y0: 0, y1: 0, line: { color: 'black', width: 1 } },
            // Upper 95% CI
            { type: 'line', x0: 0, x1: maxLag, y0: ci, y1: ci, line: { color: '#e74c3c', width: 1, dash: 'dash' } },
            // Lower 95% CI
            { type: 'line', x0: 0, x1: maxLag, y0: -ci, y1: -ci, line: { color: '#e74c3c', width: 1, dash: 'dash' } }
        ]
    });

    Plotly.newPlot('ts-acf-section', [trace], layout, createPlotlyConfig('時系列分析_ACF', []));
}

function renderInterpretation(acf, window, label) {
    const div = document.getElementById('ts-interpretation');

    // ACF(1) describes short-term persistence; it does not establish a trend by itself.
    const r1 = Number.isFinite(acf[1]) ? acf[1] : 0;
    let persistenceText = '';
    if (r1 > 0.8) persistenceText = '直前と似た値が続く動きが、とても強い結果です。';
    else if (r1 > 0.5) persistenceText = '直前と似た値が続くことが多い結果です。';
    else if (r1 < -0.5) persistenceText = '高い値の次に低い値が来るなど、反対方向に動くことが多い結果です。';
    else if (Math.abs(r1) < 0.2) persistenceText = '直前の値とのつながりは弱い結果です。';
    else persistenceText = '直前の値とのつながりは弱めから中程度です。';

    let persistenceTextEn = '';
    if (r1 > 0.8) persistenceTextEn = 'Very strong short-term persistence is present.';
    else if (r1 > 0.5) persistenceTextEn = 'Similar values often follow one another.';
    else if (r1 < -0.5) persistenceTextEn = 'Values often alternate in direction, such as a high value followed by a low one.';
    else if (Math.abs(r1) < 0.2) persistenceTextEn = 'The relationship with the immediately preceding value is weak.';
    else persistenceTextEn = 'The relationship with the immediately preceding value is weak to moderate.';

    const japanese = `
        <h4 style="color: #1e90ff; margin-bottom: 1rem;"><i class="fas fa-lightbulb"></i> 結果を読む</h4>
        <p><strong>長い流れ:</strong><br>
        ${window}項移動平均線（青線）で、細かな上下をならした動きを見ます。上昇・下降・横ばいのどれに近いかは、この線と元の値を一緒に確認します。</p>
        <p><strong>値の続きやすさ:</strong><br>
        1時点前との自己相関は <strong>${r1.toFixed(2)}</strong> で、${persistenceText} ただし、この値だけで上昇や下降のトレンドがあるとは決められません。</p>
        <p><strong>周期:</strong><br>
        ACFグラフで同じ間隔ごとに大きな棒が現れると、繰り返す動きの手がかりになります。赤い破線を越える棒がどの間隔にあるかを見ます。</p>
    `;
    const english = `
        <h4 style="color: #1e90ff; margin-bottom: 1rem;"><i class="fas fa-lightbulb"></i> Reading the results</h4>
        <p><strong>Long-term movement:</strong><br>
        The ${window}-point moving average (blue line) smooths short-term fluctuations. Compare it with the original values before describing the series as rising, falling, or level.</p>
        <p><strong>Short-term persistence:</strong><br>
        The lag-1 autocorrelation is <strong>${r1.toFixed(2)}</strong>. ${persistenceTextEn} This value alone does not establish an upward or downward trend.</p>
        <p><strong>Recurring patterns:</strong><br>
        Repeated large ACF bars at regular lags can suggest a cycle. Check which lags, if any, extend beyond the red dashed reference lines.</p>
    `;
    div.innerHTML = bilingualHtml(japanese, english);
}
