/**
 * @fileoverview マン・ホイットニーのU検定
 * @module mann_whitney
 * @description 2群間のノンパラメトリック検定（順序尺度・非正規分布用）
 */

import { exactRankP } from '../utils/rank_permutation.js';
import { toNumericCell, renderDataOverview, createVariableSelector, createAnalysisButton, renderSampleSizeInfo, createPlotlyConfig, createVisualizationControls, getTategakiAnnotation, getAcademicLayout, academicColors, InterpretationHelper, escapeHtml, generateAPATableHtml, addSignificanceBrackets } from '../utils.js';

// マン・ホイットニーのU検定を実行
function runMannWhitneyTest(currentData, ordinal) {
    const groupVar = document.getElementById('group-var').value;
    const depVarSelect = document.getElementById('dep-var-multiselect-hidden');
    const selectedVars = depVarSelect ? Array.from(depVarSelect.selectedOptions).map(o => o.value) : [];

    if (!groupVar) {
        alert('グループ変数を選択してください');
        return;
    }
    if (selectedVars.length === 0) {
        alert('従属変数を少なくとも1つ選択してください');
        return;
    }

    if (selectedVars.includes(groupVar)) {
        alert('グループと比べる値には別の列を選んでください。');
        return;
    }
    document.getElementById('results-section').dataset.usedColumns = JSON.stringify([groupVar, ...selectedVars]);
    const groupOf = row => String(row[groupVar] ?? '').trim();
    const groups = [...new Set(currentData.map(groupOf).filter(Boolean))];
    if (groups.length !== 2) {
        alert(`グループ変数は2群である必要があります（現在: ${groups.length}群）`);
        return;
    }

    const resultsContainer = document.getElementById('test-results-section');
    resultsContainer.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-calculator"></i> 分析結果
            </h4>
            <div id="test-results-table"></div>
            <div style="margin-top: 1.5rem;">
               <h5 style="font-size: 1.1rem; color: #4b5563; margin-bottom: 0.5rem;"><i class="fas fa-file-alt"></i> 論文報告用テーブル (APAスタイル風)</h5>
               <p style="font-size: 0.9rem; color: #6b7280; margin-bottom: 0.5rem;">横に長い表は左右にスクロールできます。「表をコピー」で全列をコピーします。</p>
               <div id="reporting-table-container"></div>
            </div>
        </div>
    `;

    const group0Data = currentData.filter(row => groupOf(row) === groups[0]);
    const group1Data = currentData.filter(row => groupOf(row) === groups[1]);
    const testResults = [];
    const skippedVars = [];

    selectedVars.forEach(varName => {
        // データ抽出
        const group0Values = group0Data.map(row => toNumericCell(row[varName])).filter(v => !isNaN(v));
        const group1Values = group1Data.map(row => toNumericCell(row[varName])).filter(v => !isNaN(v));

        if (group0Values.length < 2 || group1Values.length < 2) {
            skippedVars.push(varName);
            return;
        }

        // 群別記述統計量
        const stats0 = {
            mean: jStat.mean(group0Values),
            sd: jStat.stdev(group0Values, true),
            median: jStat.median(group0Values)
        };
        const stats1 = {
            mean: jStat.mean(group1Values),
            sd: jStat.stdev(group1Values, true),
            median: jStat.median(group1Values)
        };

        // ランク計算
        const n1 = group0Values.length;
        const n2 = group1Values.length;
        const allData = [
            ...group0Values.map(v => ({ val: v, group: 0 })),
            ...group1Values.map(v => ({ val: v, group: 1 }))
        ];

        allData.sort((a, b) => a.val - b.val);

        // ランク付け (同順位は平均ランク)
        let i = 0;
        while (i < allData.length) {
            let j = i + 1;
            while (j < allData.length && allData[j].val === allData[i].val) j++;
            const rankSum = (i + 1 + j) * (j - i) / 2.0;
            const avgRank = rankSum / (j - i);
            for (let k = i; k < j; k++) allData[k].rank = avgRank;
            i = j;
        }

        let rankSum1 = 0, rankSum2 = 0;
        allData.forEach(d => { if (d.group === 0) rankSum1 += d.rank; else rankSum2 += d.rank; });

        const u1 = rankSum1 - (n1 * (n1 + 1)) / 2;
        const u2 = rankSum2 - (n2 * (n2 + 1)) / 2;
        const u = Math.min(u1, u2);

        const meanU = (n1 * n2) / 2;
        const ties = {};
        allData.forEach(d => { ties[d.val] = (ties[d.val] || 0) + 1; });
        let tieCorrection = 0;
        const N = n1 + n2;
        for (const val in ties) { const t = ties[val]; if (t > 1) tieCorrection += (t * t * t - t); }
        const varianceU = (n1 * n2 * (N * N * N - N - tieCorrection)) / (12 * N * (N - 1));
        const stdU = Math.sqrt(varianceU);

        let zRaw = 0;
        if (stdU > 0) zRaw = (u - meanU) / stdU;
        const z = Math.abs(zRaw);
        const pLower = jStat.normal.cdf(zRaw, 0, 1);
        const exactP = N <= 30 ? exactRankP(allData.map(d => d.rank), rankSum1, n1) : null;
        const p_value = exactP ?? (2 * Math.min(pLower, 1 - pLower));
        const r = z / Math.sqrt(N);

        let significance = p_value < 0.01 ? '**' : p_value < 0.05 ? '*' : p_value < 0.10 ? '†' : 'n.s.';

        const meanRank1 = rankSum1 / n1;
        const meanRank2 = rankSum2 / n2;

        testResults.push({
            varName, groups, exact: exactP !== null, meanRank1, meanRank2, u, z, p_value, r, significance,
            group0Values, group1Values, n1, n2, rankSum1, rankSum2,
            stats0, stats1
        });
    });

    // Keep the same observations and precision in the display, copy and report.
    const labels = groups.map(escapeHtml);
    const descriptions = ordinal ? ['平均順位'] : ['平均', 'SD', '中央値'];
    const rows = testResults.map(res => [
        escapeHtml(res.varName), `${res.n1} / ${res.n2}`, `N=${res.n1 + res.n2}`,
        ...(ordinal ? [res.meanRank1, res.meanRank2]
            : [res.stats0, res.stats1].flatMap(stats => [stats.mean, stats.sd, stats.median])
        ).map(value => value.toFixed(2)),
        res.exact ? '並べ替え' : '正規近似',
        res.p_value < 0.001 ? '&lt; .001' : res.p_value.toFixed(3),
        `${res.u} ${res.significance}`, res.r.toFixed(2)
    ]);
    const headers = ['変数', `有効数（${labels[0]} / ${labels[1]}）`, '合計',
        ...labels.flatMap(group => descriptions.map(label => `${group}<br>${label}`)),
        '計算法', '両側 p', '統計量（U）', '効果量（r）'];
    const note = '有効数は群と数値がそろった行です。合計30件以下では同順位を保って群を全通り並べ替えます。両側 p は小さい方の片側確率の2倍です（上限1）。効果量 r は正規近似の |Z| / √N です。';
    let resultsTableHtml = rows.length ? `
        <div class="table-container mw-results" role="region" aria-label="U検定の結果" tabindex="0" style="overflow-x: auto;"><table class="table">
            <thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
            <tbody>${rows.map(row => `<tr>${row.map((cell, i) => `<td data-heading="${headers[i].replace('<br>', ' ')}">${cell}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div><p>${note}</p>` : '';

    if (skippedVars.length > 0) {
        resultsTableHtml += `<div class="warning-message" style="margin-top: 1rem; padding: 1rem; background-color: #fffbe6; border: 1px solid #fde68a; border-radius: 4px; color: #92400e;">
            <strong>注意:</strong> 次の変数は、片方または両方のグループのサンプルサイズが2未満だったため、分析から除外されました: ${skippedVars.map(escapeHtml).join(', ')}
        </div>`;
    }

    document.getElementById('test-results-table').innerHTML = resultsTableHtml;

    if (rows.length) {
        const reportHeaders = ['Measure', `n (${labels[0]} / ${labels[1]})`, 'Total',
            ...labels.flatMap(group => (ordinal ? ['Mean Rank'] : ['M', 'SD', 'Mdn']).map(label => `${group} ${label}`)),
            'Method', 'p', 'U', 'r'];
        document.getElementById('reporting-table-container').innerHTML = generateAPATableHtml(
            'mw-apa-table', 'Table 1. Results of Mann-Whitney U Test', reportHeaders, rows, note
        );
        if (testResults.length === 1) {
            const { n1, n2 } = testResults[0];
            renderSampleSizeInfo(resultsContainer, n1 + n2, [
                { label: groups[0], count: n1 }, { label: groups[1], count: n2 },
                { label: '除外した行', count: currentData.length - n1 - n2 }
            ]);
        }
        displayInterpretation(testResults);
        displayVisualization(testResults);
    } else {
        document.getElementById('interpretation-section').replaceChildren();
        document.getElementById('visualization-section').replaceChildren();
    }
    document.getElementById('results-section').style.display = 'block';
}

function displayInterpretation(testResults) {
    const container = document.getElementById('interpretation-section');
    container.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-comment-dots"></i> 結果の解釈
            </h4>
            <div id="interpretation-content"></div>
        </div>
    `;
    const contentContainer = document.getElementById('interpretation-content');

    let interpretationHtml = '<ul style="list-style-type: disc; padding-left: 1.5rem; line-height: 1.6;">';

    testResults.forEach(result => {
        const text = InterpretationHelper.interpretMannWhitney(result.p_value, result.meanRank1, result.meanRank2, result.groups.map(escapeHtml), result.r);
        interpretationHtml += `<li style="margin-bottom: 0.5rem;"><strong>${escapeHtml(result.varName)}</strong>　${text}</li>`;
    });
    interpretationHtml += '</ul>';

    contentContainer.innerHTML = interpretationHtml;
}

function displayVisualization(testResults) {
    const container = document.getElementById('visualization-section');
    container.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-chart-bar"></i> 可視化
            </h4>
            <div id="visualization-controls-container"></div>
            <div id="plots-container"></div>
        </div>
    `;

    const controlsContainer = document.getElementById('visualization-controls-container');
    const { axisControl, titleControl } = createVisualizationControls(controlsContainer);

    const plotsContainer = document.getElementById('plots-container');
    plotsContainer.innerHTML = '';

    testResults.forEach((result, index) => {
        const plotId = `plot-${index}`;
        const plotDiv = document.createElement('div');
        plotDiv.id = plotId;
        plotDiv.className = 'plot-container';
        plotDiv.style.width = '640px';
        plotDiv.style.maxWidth = '100%';
        plotDiv.style.margin = '0 auto';
        plotsContainer.appendChild(plotDiv);

        // Box plot with jittered points (boxpoints: 'all')
        const trace0 = {
            y: result.group0Values,
            type: 'box',
            name: result.groups[0],
            marker: { color: academicColors.palette[0] },
            fillcolor: academicColors.boxFill,
            line: { color: academicColors.boxLine },
            boxpoints: 'all',
            jitter: 0.25,
            pointpos: -1.25,
            width: 0.38
        };

        const trace1 = {
            y: result.group1Values,
            type: 'box',
            name: result.groups[1],
            marker: { color: academicColors.palette[1] },
            fillcolor: academicColors.boxFill,
            line: { color: academicColors.palette[1] },
            boxpoints: 'all',
            jitter: 0.25,
            pointpos: -1.25,
            width: 0.38
        };

        const data = [trace0, trace1];

        const title = titleControl.checked ? `分布の比較: ${result.varName}` : '';

        const layout = getAcademicLayout({
            title,
            yaxis: {
                title: axisControl.checked ? result.varName : '',
                zeroline: false
            },
            showlegend: false,
            margin: { t: 60, b: 80, l: 60, r: 20 },
            boxgap: 0.25,
            shapes: [],
            annotations: []
        });

        // Add significance brackets
        // For box plots, yMax is the max of the data (plus some whiskers, outliers)
        const yMax = Math.max(
            ...result.group0Values,
            ...result.group1Values
        );
        const yMin = Math.min(
            ...result.group0Values,
            ...result.group1Values
        );
        const yRange = yMax - yMin;

        const pairs = [{
            g1: result.groups[0],
            g2: result.groups[1],
            significance: result.significance,
            p: result.p_value
        }];

        addSignificanceBrackets(
            layout,
            pairs,
            result.groups,
            yMax,
            yRange,
            { yMin, baselineZero: false }
        );

        const config = createPlotlyConfig('Mann-Whitney_U', result.varName);

        Plotly.newPlot(plotId, data, layout, config);
    });

    const updateAllPlots = () => {
        testResults.forEach((result, index) => {
            const plotId = `plot-${index}`;
            const title = titleControl.checked ? `分布の比較: ${result.varName}` : '';

            const updateObj = {
                'title.text': title,
                'yaxis.title': axisControl.checked ? result.varName : ''
            };

            Plotly.relayout(plotId, updateObj);
        });
    };

    axisControl.addEventListener('change', updateAllPlots);
    titleControl.addEventListener('change', updateAllPlots);
}

export function render(container, currentData, characteristics, context = {}) {
    container.innerHTML = String.raw`
        <div class="mann-whitney-container">
            <div class="analysis-title">
                <h3>マン・ホイットニーのU検定</h3>
                <p>別々の2グループの値をまとめて順位をつけ、順位に偏りがあるか調べます。</p>
            </div>

            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note">
                        <strong><i class="fas fa-lightbulb"></i> マン・ホイットニーのU検定とは？</strong>
                        <p>2群の値を一緒に並べて順位をつけます。同じ値には平均順位を割り当てます。少人数では違いを捉えにくいため、図で個々の値も確かめましょう。</p>
                    </div>
                    <h4>どういう時に使うの？</h4>
                    <ul>
                        <li><i class="fas fa-check"></i> <strong>順位データ:</strong> 「徒競走の順位」や「5段階評価」など、明確な数値ではないデータを比較したいとき</li>
                        <li><i class="fas fa-check"></i> <strong>外れ値がある:</strong> 一人だけ極端に点数が高い人がいて、平均値が信用できないとき</li>
                    </ul>
                    <h4>結果の読み方</h4>
                    <ul>
                        <li><strong>p値:</strong> 0.05より小さい場合、2群の順位に偏りがあると考えます。平均値の差については判断できません。</li>
                        <li><strong>Z値・U値:</strong> 検定のための統計量です。報告するときに使います。</li>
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
                        <p>マン・ホイットニーのU検定 (Wilcoxon Rank Sum Test) を使用しています。</p>
                        <ul>
                            <li><strong>統計量 (U):</strong> 順位和から算出 (\( U_1 = R_1 - \frac{n_1(n_1+1)}{2} \))</li>
                            <li><strong>p値:</strong> 有効数の合計が30件以下では群の割り当てを全通り調べます。31件以上では同順位を補正した正規近似を使います。</li>
                            <li><strong>効果量 (r):</strong> \( r = \frac{|Z|}{\sqrt{N}} \) （Nは総サンプル数）</li>
                            <li>※ 大標本では正規近似を使用します。同順位の多さや各群の標本数も確認してください。</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div id="u-test-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                <div id="group-var-container" style="margin-bottom: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
                <div id="dep-var-container" style="padding: 1rem; background: #fafbfc; border-radius: 8px;">
                        <div id="dep-var-multiselect"></div>
                </div>
                <div id="run-btn-container" style="margin-top: 1.5rem;"></div>
            </div>
            
            <div id="results-section" style="display: none;">
                <div id="summary-stats-section"></div>
                <div id="test-results-section"></div>
                <div id="interpretation-section"></div>
                <div id="visualization-section"></div>
            </div>
        </div>
    `;

    renderDataOverview('#u-test-data-overview', currentData, characteristics, { initiallyCollapsed: true });

    const { numericColumns, categoricalColumns } = characteristics;

    createVariableSelector('group-var-container', categoricalColumns, 'group-var', {
        label: '<i class="fas fa-layer-group"></i> グループ変数（カテゴリ変数、2群）を選択:',
        multiple: false, placeholder: '選択してください...'
    });

    createVariableSelector('dep-var-multiselect', numericColumns, 'dep-var-multiselect-hidden', {
        label: '<i class="fas fa-check-square"></i> 検定変数を複数選択:',
        multiple: true,
        placeholder: '変数を選択...'
    });

    createAnalysisButton('run-btn-container', '分析を実行', () => runMannWhitneyTest(currentData, context.scale === 'ordinal'), { id: 'run-u-test-btn' });
}
