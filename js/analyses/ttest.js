/**
 * @fileoverview t検定モジュール
 * 対応なしt検定、対応ありt検定、1サンプルt検定を実行
 * @module analyses/ttest
 */
import { readPairs, clearReading } from './reading.js';
import { pairedRecords } from '../utils/survey_records.js';
import { pairingError, renderPairEvidence, signed } from './paired_evidence.js';
import { bilingualHtml, escapeHtml, renderDataOverview, createVariableSelector, createAnalysisButton, renderSampleSizeInfo, createPlotlyConfig, createVisualizationControls, getTategakiAnnotation, getBottomTitleAnnotation, InterpretationHelper, generateAPATableHtml, calculateLeveneTest, addSignificanceBrackets } from '../utils.js';
import { performHolmCorrection } from '../utils/stat_distributions.js';
import { displayVisualization } from './ttest/visualization.js';

function getSignificanceMarker(p) {
    return p < 0.01 ? '**' : p < 0.05 ? '*' : p < 0.1 ? '†' : 'n.s.';
}

function formatTablePValue(p) {
    return p < 0.001 ? '&lt; .001' : p.toFixed(3);
}

/**
 * Treat the outcomes selected in one run as one family and attach Holm-adjusted p values.
 * Raw p values remain available for transparent reporting.
 * @param {Array<{p_value:number}>} results
 * @returns {Array<object>}
 */
export function applyHolmToTTestResults(results) {
    const adjusted = results.length > 1
        ? performHolmCorrection(results.map((result, index) => ({ p: result.p_value, index })))
        : results.map((result, index) => ({ p: result.p_value, p_holm: result.p_value, index }));

    results.forEach((result, index) => {
        result.p_adjusted = adjusted[index].p_holm;
        result.inference_p = result.p_adjusted;
        result.significance = getSignificanceMarker(result.inference_p);
    });
    return results;
}




/**
 * 要約統計量の計算と表示
 * @param {string[]} variables - 分析対象の変数名配列
 * @param {Object[]} currentData - データ配列
 * @returns {void}
 */
function displaySummaryStatistics(variables, currentData) {
    const container = document.getElementById('summary-stats-section');

    let tableHtml = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-table"></i> 要約統計量（列ごとに集計）
            </h4>
            <p>検定には群やペアの値がそろった行を使います。検定に使った数は下の結果表で確認できます。</p>
            <div class="table-container" style="overflow-x: auto;">
                <table class="table">
                    <thead style="background: #f8f9fa;">
                        <tr>
                            <th style="font-weight: bold; color: #495057;">変数名</th>
                            <th>有効N</th>
                            <th>平均値</th>
                            <th>中央値</th>
                            <th>標準偏差</th>
                            <th>分散</th>
                            <th>最小値</th>
                            <th>最大値</th>
                        </tr>
                    </thead>
                    <tbody>
    `;

    variables.forEach(varName => {
        const values = currentData.map(row => row[varName]).filter(v => v != null && !isNaN(v));
        if (values.length > 0) {
            const jstat = jStat(values);
            const stats = {
                n: values.length,
                mean: jstat.mean(),
                median: jstat.median(),
                std: jstat.stdev(true),
                variance: jstat.variance(true),
                min: jstat.min(),
                max: jstat.max()
            };

            tableHtml += `
                <tr>
                    <td style="font-weight: bold; color: #1e90ff;">${varName}</td>
                    <td>${stats.n}</td>
                    <td>${stats.mean.toFixed(2)}</td>
                    <td>${stats.median.toFixed(2)}</td>
                    <td>${stats.std.toFixed(2)}</td>
                    <td>${stats.variance.toFixed(2)}</td>
                    <td>${stats.min.toFixed(2)}</td>
                    <td>${stats.max.toFixed(2)}</td>
                </tr>
            `;
        }
    });

    tableHtml += `
                    </tbody>
                </table>
            </div>
        </div>
    `;

    container.innerHTML = tableHtml;
}


// Mirror both header levels on narrow screens without altering copied cells.
function renderComparisonTable(html, results, paired = false) {
    const target = document.getElementById('test-results-table');
    target.innerHTML = html;
    if (!results.length) {
        target.querySelector('.table-container')?.remove();
        target.querySelector('p')?.remove();
        target.closest('#test-results-section').querySelector('h5')?.remove();
        return;
    }
    target.querySelector('.table-container').classList.add('t-results');
    target.querySelectorAll('tbody tr').forEach((row, i) => {
        const [a, b] = results[i].groups;
        const headings = ['', `${a} 平均`, `${a} SD`, `${b} 平均`, `${b} SD`,
            '|t|', 'df', 'p', paired ? '|dz|' : '|d|', `95% CI（${a} − ${b}）`,
            paired ? '有効ペア数' : `有効数（${a} / ${b}）`];
        [...row.cells].forEach((cell, j) => { cell.dataset.heading = headings[j]; });
    });
}

/**
 * 対応なしt検定（独立サンプルt検定）を実行
 * グループ変数で分けた2群間の平均値の差を検定
 * @param {Object[]} currentData - データ配列
 * @returns {void}
 */
function runIndependentTTest(currentData) {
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

    const groups = [...new Set(currentData.map(row => row[groupVar]).filter(v => v != null))];
    if (groups.length !== 2) {
        alert(`グループ変数は2群である必要があります（現在: ${groups.length}群）`);
        return;
    }

    if (selectedVars.includes(groupVar)) {
        alert('グループと比べる値には別の列を選んでください。');
        return;
    }
    document.getElementById('results-section').dataset.usedColumns = JSON.stringify([groupVar, ...selectedVars]);
    displaySummaryStatistics(selectedVars, currentData.filter(row => row[groupVar] != null));

    const resultsContainer = document.getElementById('test-results-section');
    resultsContainer.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-calculator"></i> 平均値の差の検定（対応なし）
            </h4>
            <div id="test-results-table"></div>
            <div style="margin-top: 1.5rem;">
               <h5 style="font-size: 1.1rem; color: #4b5563; margin-bottom: 0.5rem;"><i class="fas fa-file-alt"></i> 論文報告用テーブル (APAスタイル風)</h5>
               <div id="reporting-table-container-indep"></div>
            </div>
        </div>
    `;

    const group0Data = currentData.filter(row => row[groupVar] === groups[0]);
    const group1Data = currentData.filter(row => row[groupVar] === groups[1]);

    let resultsTableHtml = `
        <div class="table-container" style="overflow-x: auto;">
            <table class="table analysis-table">
                <thead style="background: #f8f9fa;">
                    <tr>
                        <th rowspan="2" style="font-weight: bold; color: #495057; vertical-align: middle;">変数</th>
                        <th colspan="2">${escapeHtml(groups[0])}</th>
                        <th colspan="2">${escapeHtml(groups[1])}</th>
                        <th colspan="5">差の検定（左群 − 右群）</th>
                        <th rowspan="2">有効数<br>（${escapeHtml(groups[0])} / ${escapeHtml(groups[1])}）</th>
                    </tr>
                    <tr>
                        <th>平均</th>
                        <th>SD</th>
                        <th>平均</th>
                        <th>SD</th>
                        <th>|t|</th>
                        <th>df</th>
                        <th>p<br><small id="ttest-p-column-note">(Levene p)</small></th>
                        <th>効果量(d)</th>
                        <th>平均差の<br>95% CI</th>
                    </tr>
                </thead>
                <tbody>
    `;

    const testResults = [];
    const skippedVars = [];

    selectedVars.forEach(varName => {
        const group0Values = group0Data.map(row => row[varName]).filter(v => v != null && !isNaN(v));
        const group1Values = group1Data.map(row => row[varName]).filter(v => v != null && !isNaN(v));

        if (group0Values.length < 2 || group1Values.length < 2) {
            skippedVars.push(`${varName}（いずれかの群が2件未満）`);
            return;
        }

        const n1 = group0Values.length;
        const n2 = group1Values.length;
        const mean1 = jStat.mean(group0Values);
        const mean2 = jStat.mean(group1Values);
        const std1 = jStat.stdev(group0Values, true);
        const std2 = jStat.stdev(group1Values, true);
        const var1 = std1 * std1;
        const var2 = std2 * std2;

        const se_welch = Math.sqrt(var1 / n1 + var2 / n2);
        const pooled_std = Math.sqrt(((n1 - 1) * var1 + (n2 - 1) * var2) / (n1 + n2 - 2));
        if (!Number.isFinite(se_welch) || se_welch === 0 || !Number.isFinite(pooled_std) || pooled_std === 0) {
            skippedVars.push(`${varName}（群内分散が0）`);
            return;
        }
        const t_stat = (mean1 - mean2) / se_welch;
        const df_numerator = (var1 / n1 + var2 / n2) ** 2;
        const df_denominator = (var1 / n1) ** 2 / (n1 - 1) + (var2 / n2) ** 2 / (n2 - 1);
        const df_welch = df_numerator / df_denominator;
        const p_value = jStat.studentt.cdf(-Math.abs(t_stat), df_welch) * 2;
        const cohens_d = Math.abs((mean1 - mean2) / pooled_std);

        const t_crit = jStat.studentt.inv(0.975, df_welch);
        const meanDiff = mean1 - mean2;
        const margin = t_crit * se_welch;
        const ci_95_low = meanDiff - margin;
        const ci_95_high = meanDiff + margin;
        const levenes = calculateLeveneTest(group0Values, group1Values);

        testResults.push({
            varName, groups, mean1, mean2, std1, std2, n1, n2,
            t_stat, p_value, cohens_d, df: df_welch, levenes,
            ci_95_low, ci_95_high,
            group0Values, group1Values, groupVar
        });
    });

    applyHolmToTTestResults(testResults);
    const hasMultipleTests = testResults.length > 1;
    testResults.forEach(result => {
        const levenesPStr = formatTablePValue(result.levenes.p);
        const levenesSign = result.levenes.p < 0.05
            ? '<i class="fas fa-exclamation-triangle" style="color: #d97706;" title="2群の分散は等しいとは言えません。Welchのt検定の結果を使います（easyStatの標準設定です）。"></i>'
            : '<i class="fas fa-check" style="color: #10b981;" title="2群の分散が異なるとは判断されませんでした。"></i>';
        const inferenceHtml = hasMultipleTests
            ? `${formatTablePValue(result.p_value)}<br><small><strong>Holm ${formatTablePValue(result.p_adjusted)} ${result.significance}</strong></small>`
            : `${formatTablePValue(result.p_value)} <strong>${result.significance}</strong>`;
        resultsTableHtml += `
            <tr>
                <td style="font-weight: bold; color: #1e90ff;">${escapeHtml(result.varName)}</td>
                <td>${result.mean1.toFixed(2)}</td>
                <td>${result.std1.toFixed(2)}</td>
                <td>${result.mean2.toFixed(2)}</td>
                <td>${result.std2.toFixed(2)}</td>
                <td>${Math.abs(result.t_stat).toFixed(2)}</td>
                <td>${result.df.toFixed(2)}</td>
                <td data-inference-p="${result.inference_p}" data-p-adjustment="${hasMultipleTests ? 'holm' : 'none'}" style="background-color: ${result.levenes.p < 0.05 ? '#fff3cd' : 'transparent'};">
                    ${inferenceHtml}<br>
                    <small>(Levene ${levenesPStr} ${levenesSign})</small>
                </td>
                <td>${result.cohens_d.toFixed(2)}</td>
                <td>[${result.ci_95_low.toFixed(2)}, ${result.ci_95_high.toFixed(2)}]</td>
                <td>${result.n1} / ${result.n2}</td>
            </tr>
        `;
    });

    resultsTableHtml += `</tbody></table></div><p style="color: #6b7280; margin-top: 0.5rem; font-size: 0.9rem;"><strong>sign</strong>: p&lt;0.01** p&lt;0.05* p&lt;0.1†${hasMultipleTests ? '（記号と解釈はHolm補正後のp値）' : ''}</p>`;
    if (hasMultipleTests) {
        resultsTableHtml += `<div class="info-message" style="margin-top: 0.75rem;">
            <strong>複数項目の検定:</strong> 未補正p値と、同時に選んだ${testResults.length}項目に対するHolm補正p値を表示しています。判定・記号・グラフは補正後p値にそろえています。
        </div>`;
    }

    if (skippedVars.length > 0) {
        resultsTableHtml += `<div class="warning-message" style="margin-top: 1rem; padding: 1rem; background-color: #fffbe6; border: 1px solid #fde68a; border-radius: 4px; color: #92400e;">
            <strong>注意:</strong> 次の変数は、t検定の計算条件を満たさないため除外されました: ${escapeHtml(skippedVars.join(', '))}
        </div>`;
    }

    resultsTableHtml += `<div style="font-size: 0.85rem; color: #6b7280; margin-top: 0.5rem;">
        <i class="fas fa-info-circle"></i> <strong>Levene p</strong>: 等分散性の検定（Levene検定）のp値です。p &lt; .05 の場合、等分散ではない（分散が異なる）可能性が高いため、Welchのt検定（本分析のデフォルト）の結果がより信頼できます。
    </div>`;

    renderComparisonTable(resultsTableHtml, testResults);

    if (testResults.length === 1) {
        const { n1, n2 } = testResults[0];
        renderSampleSizeInfo(resultsContainer, n1 + n2, [
            { label: escapeHtml(groups[0]), count: n1 }, { label: escapeHtml(groups[1]), count: n2 },
            { label: '除外した行', count: currentData.length - n1 - n2 }
        ]);
    }

    if (testResults.length === 0) {
        document.getElementById('results-section').style.display = 'block';
        return;
    }

    displayInterpretation(testResults, groupVar, 'independent');
    displayVisualization(testResults, 'independent');

    // Generate APA Table
    const headers = ["Measure", `${groups[0]} M (SD)`, `${groups[1]} M (SD)`, "|<em>t</em>|", "<em>df</em>", "<em>p</em>"];
    if (hasMultipleTests) headers.push("<em>p</em><sub>Holm</sub>");
    headers.push("Cohen's <em>d</em>", `n (${groups[0]} / ${groups[1]})`);
    const rows = testResults.map(res => {
        const row = [
            res.varName,
            `${res.mean1.toFixed(2)} (${res.std1.toFixed(2)})`,
            `${res.mean2.toFixed(2)} (${res.std2.toFixed(2)})`,
            Math.abs(res.t_stat).toFixed(2),
            res.df.toFixed(2),
            formatTablePValue(res.p_value).replace('&lt;', '<')
        ];
        if (hasMultipleTests) row.push(formatTablePValue(res.p_adjusted).replace('&lt;', '<'));
        row.push(res.cohens_d.toFixed(2), `${res.n1} / ${res.n2}`);
        return row;
    });

    document.getElementById('reporting-table-container-indep').innerHTML =
        generateAPATableHtml(
            'ttest-indep-apa',
            'Table 1. Results of Independent Samples t-test',
            headers,
            rows,
            hasMultipleTests
                ? `Values are Mean (Standard Deviation). Two-sided p values; Holm adjustment across ${testResults.length} outcomes.`
                : 'Values are Mean (Standard Deviation). Two-sided p values.'
        );

    document.getElementById('results-section').style.display = 'block';
}

/**
 * 対応ありt検定（ペアードt検定）を実行
 * 同一被験者の事前・事後測定など、対応のあるデータの平均値の差を検定
 * @param {Object[]} currentData - データ配列
 * @param {Array<{pre: string, post: string}>} pairs - 変数ペアの配列
 * @returns {void}
 */
function runPairedTTest(currentData, pairs) {
    if (pairs.length === 0) {
        alert('分析する変数ペアを1つ以上追加してください');
        return;
    }

    const issue = pairingError(currentData);
    if (issue) { alert(issue); return; }
    const summary = document.getElementById('summary-stats-section');
    summary.replaceChildren();
    document.getElementById('results-section').dataset.usedColumns =
        JSON.stringify([...new Set(pairs.flatMap(p => [p.pre, p.post]))]);

    const resultsContainer = document.getElementById('test-results-section');
    resultsContainer.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-calculator"></i> 平均値の差の検定（対応あり）
            </h4>
            <div id="test-results-table"></div>
            <div style="margin-top: 1.5rem;">
               <h5 style="font-size: 1.1rem; color: #4b5563; margin-bottom: 0.5rem;"><i class="fas fa-file-alt"></i> 論文報告用テーブル (APAスタイル風)</h5>
               <div id="reporting-table-container-paired"></div>
            </div>
        </div>
    `;

    let resultsTableHtml = `
        <div class="table-container" style="overflow-x: auto;">
            <table class="table analysis-table">
                <thead style="background: #f8f9fa;">
                    <tr>
                        <th rowspan="2" style="font-weight: bold; color: #495057; vertical-align: middle;">ペア</th>
                        <th colspan="2">事前 / 条件1</th>
                        <th colspan="2">事後 / 条件2</th>
                        <th colspan="5">差の検定（条件1 − 条件2）</th>
                        <th rowspan="2">有効ペア数</th>
                    </tr>
                    <tr>
                        <th>平均</th>
                        <th>SD</th>
                        <th>平均</th>
                        <th>SD</th>
                        <th>|t|</th>
                        <th>df</th>
                        <th>p</th>
                        <th>効果量(dz)</th>
                        <th>平均差の<br>95% CI</th>
                    </tr>
                </thead>
                <tbody>
    `;

    const testResults = [];
    const skippedPairs = [];

    clearReading();
    let singleAudit;
    pairs.forEach(pair => {
        const { pre: preVar, post: postVar } = pair;
        const pairName = `${preVar} → ${postVar}`;

        const audit = pairedRecords(currentData, preVar, postVar);
        if (pairs.length === 1) singleAudit = audit;
        renderPairEvidence(summary, audit);
        const pairedData = audit.used;

        if (pairedData.length < 2) {
            skippedPairs.push(`${pairName}（有効ペアが2件未満）`);
            return;
        }

        const preValues = pairedData.map(p => p.a);
        const postValues = pairedData.map(p => p.b);
        const n = preValues.length;

        const mean1 = jStat.mean(preValues);
        const mean2 = jStat.mean(postValues);
        const std1 = jStat.stdev(preValues, true);
        const std2 = jStat.stdev(postValues, true);
        const diff = preValues.map((val, j) => val - postValues[j]);
        const diffMean = jStat.mean(diff);
        const diffStd = jStat.stdev(diff, true);
        if (!Number.isFinite(diffStd) || diffStd === 0) {
            skippedPairs.push(`${pairName}（差得点の分散が0）`);
            return;
        }
        const se = diffStd / Math.sqrt(n);
        const t_stat = diffMean / se;
        const df = n - 1;
        const p_value = jStat.studentt.cdf(-Math.abs(t_stat), df) * 2;
        const cohens_d = Math.abs(diffMean / diffStd);
        const t_crit = jStat.studentt.inv(0.975, df);
        const margin = t_crit * se;
        const ci_95_low = diffMean - margin;
        const ci_95_high = diffMean + margin;

        testResults.push({
            varName: pairName, diffMean,
            groups: [pair.pre, pair.post],
            mean1, mean2, std1, std2, n1: n, n2: n, t_stat, p_value, cohens_d, df,
            ci_95_low, ci_95_high,
            group0Values: preValues,
            group1Values: postValues
        });
    });

    applyHolmToTTestResults(testResults);
    const hasMultipleTests = testResults.length > 1;
    testResults.forEach(result => {
        const inferenceHtml = hasMultipleTests
            ? `${formatTablePValue(result.p_value)}<br><small><strong>Holm ${formatTablePValue(result.p_adjusted)} ${result.significance}</strong></small>`
            : `${formatTablePValue(result.p_value)} <strong>${result.significance}</strong>`;
        resultsTableHtml += `
            <tr>
                <td style="font-weight: bold; color: #1e90ff;">${escapeHtml(result.varName)}</td>
                <td>${result.mean1.toFixed(2)}</td>
                <td>${result.std1.toFixed(2)}</td>
                <td>${result.mean2.toFixed(2)}</td>
                <td>${result.std2.toFixed(2)}</td>
                <td>${Math.abs(result.t_stat).toFixed(2)}</td>
                <td>${result.df}</td>
                <td data-inference-p="${result.inference_p}" data-p-adjustment="${hasMultipleTests ? 'holm' : 'none'}">${inferenceHtml}</td>
                <td>${result.cohens_d.toFixed(2)}</td>
                <td>[${result.ci_95_low.toFixed(2)}, ${result.ci_95_high.toFixed(2)}]</td>
                <td>${result.n1}</td>
            </tr>
        `;
    });

    resultsTableHtml += `</tbody></table></div><p style="color: #6b7280; margin-top: 0.5rem; font-size: 0.9rem;"><strong>sign</strong>: p&lt;0.01** p&lt;0.05* p&lt;0.1†${hasMultipleTests ? '（記号と解釈はHolm補正後のp値）' : ''}</p>`;
    if (hasMultipleTests) {
        resultsTableHtml += `<div class="info-message" style="margin-top: 0.75rem;">
            <strong>複数ペアの検定:</strong> 未補正p値と、同時に選んだ${testResults.length}ペアに対するHolm補正p値を表示しています。判定・記号・グラフは補正後p値にそろえています。
        </div>`;
    }

    if (skippedPairs.length > 0) {
        resultsTableHtml += `<div class="warning-message" style="margin-top: 1rem; padding: 1rem; background-color: #fffbe6; border: 1px solid #fde68a; border-radius: 4px; color: #92400e;">
            <strong>注意:</strong> 次の変数ペアは、t検定の計算条件を満たさないため除外されました: ${escapeHtml(skippedPairs.join(', '))}
        </div>`;
    }

    renderComparisonTable(resultsTableHtml, testResults, true);

    if (testResults.length === 1) {
        const n = testResults[0].n1;
        renderSampleSizeInfo(resultsContainer, n, [{ label: '表内で両方の値がそろわない行', count: currentData.length - n }]);
    }

    if (testResults.length === 0) {
        document.getElementById('results-section').style.display = 'block';
        return;
    }

    displayInterpretation(testResults, null, 'paired');
    displayVisualization(testResults, 'paired');

    // Generate APA Table for Paired
    const headersPaired = ["Pair", "Pre M (SD)", "Post M (SD)", "|<em>t</em>|", "<em>df</em>", "<em>p</em>"];
    if (hasMultipleTests) headersPaired.push("<em>p</em><sub>Holm</sub>");
    headersPaired.push("Mean difference (Pre − Post)", "95% CI", "<em>d<sub>z</sub></em>", "n (pairs)");
    const rowsPaired = testResults.map(res => {
        const row = [
            res.varName,
            `${res.mean1.toFixed(2)} (${res.std1.toFixed(2)})`,
            `${res.mean2.toFixed(2)} (${res.std2.toFixed(2)})`,
            Math.abs(res.t_stat).toFixed(2),
            res.df.toFixed(0),
            formatTablePValue(res.p_value).replace('&lt;', '<')
        ];
        if (hasMultipleTests) row.push(formatTablePValue(res.p_adjusted).replace('&lt;', '<'));
        row.push(signed(res.diffMean), `[${res.ci_95_low.toFixed(2)}, ${res.ci_95_high.toFixed(2)}]`,
            res.cohens_d.toFixed(2), String(res.n1));
        return row;
    });

    document.getElementById('reporting-table-container-paired').innerHTML =
        generateAPATableHtml(
            'ttest-paired-apa',
            'Table 2. Results of Paired Samples t-test',
            headersPaired,
            rowsPaired,
            hasMultipleTests
                ? `Values are Mean (Standard Deviation). Two-sided p values; Holm adjustment across ${testResults.length} pairs.`
                : 'Values are Mean (Standard Deviation). Two-sided p values.'
        );

    document.getElementById('results-section').style.display = 'block';
    if (singleAudit) readPairs(currentData, singleAudit, testResults[0]);
}

/**
 * 1サンプルt検定を実行
 * サンプルの平均値が特定の母平均と有意に異なるかを検定
 * @param {Object[]} currentData - データ配列
 * @returns {void}
 */
function runOneSampleTTest(currentData) {
    const varName = document.getElementById('one-sample-var').value;
    const mu = parseFloat(document.getElementById('one-sample-mu').value);

    if (!varName) {
        alert('検定する変数を選択してください');
        return;
    }
    if (isNaN(mu)) {
        alert('検定値を正しく入力してください');
        return;
    }

    document.getElementById('results-section').dataset.usedColumns = JSON.stringify([varName]);
    displaySummaryStatistics([varName], currentData);

    const values = currentData.map(row => row[varName]).filter(v => v != null && !isNaN(v));

    if (values.length < 2) {
        alert('有効なデータが不足しています（最低2つ必要）');
        return;
    }

    const n = values.length;
    const mean = jStat.mean(values);
    const std = jStat.stdev(values, true);
    if (!Number.isFinite(std) || std === 0) {
        alert(`変数「${varName}」の分散が0です。1サンプルt検定を計算できません。`);
        return;
    }
    const se = std / Math.sqrt(n);
    const t_stat = (mean - mu) / se;
    const df = n - 1;
    const p_value = jStat.studentt.cdf(-Math.abs(t_stat), df) * 2;
    const cohens_d = Math.abs(mean - mu) / std;
    let significance = p_value < 0.01 ? '**' : p_value < 0.05 ? '*' : p_value < 0.1 ? '†' : 'n.s.';

    const t_crit = jStat.studentt.inv(0.975, df);
    const meanDiff = mean - mu;
    const margin = t_crit * se;
    const ci_95_low = meanDiff - margin;
    const ci_95_high = meanDiff + margin;
    const ci95Str = `[${ci_95_low.toFixed(2)}, ${ci_95_high.toFixed(2)}]`;

    const resultsContainer = document.getElementById('test-results-section');
    resultsContainer.innerHTML = `
        <div style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
            <h4 style="color: #1e90ff; margin-bottom: 1rem; font-size: 1.3rem; font-weight: bold;">
                <i class="fas fa-calculator"></i> 1サンプルのt検定
            </h4>
            <div class="table-container">
                <table class="table analysis-table">
                    <thead style="background: #f8f9fa;">
                        <tr>
                            <th rowspan="2" style="font-weight: bold; color: #495057; vertical-align: middle;">変数</th>
                            <th colspan="2">データ</th>
                            <th colspan="5">差の検定</th>
                        </tr>
                        <tr>
                            <th>平均</th>
                            <th>SD</th>
                            <th>検定値(μ)</th>
                            <th>|t|</th>
                            <th>df</th>
                            <th>p</th>
                            <th>効果量(d)</th>
                            <th>平均差の<br>95% CI</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="font-weight: bold; color: #1e90ff;">${varName}</td>
                            <td>${mean.toFixed(2)}</td>
                            <td>${std.toFixed(2)}</td>
                            <td>${mu.toFixed(2)}</td>
                            <td>${Math.abs(t_stat).toFixed(2)}</td>
                            <td>${df}</td>
                            <td>${p_value < 0.001 ? '< .001' : p_value.toFixed(3)} <strong>${significance}</strong></td>
                            <td>${cohens_d.toFixed(2)}</td>
                            <td>${ci95Str}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div style="margin-top: 1.5rem;">
               <h5 style="font-size: 1.1rem; color: #4b5563; margin-bottom: 0.5rem;"><i class="fas fa-file-alt"></i> 論文報告用テーブル (APAスタイル風)</h5>
               <div id="reporting-table-container-one-sample"></div>
            </div>
        </div>
    `;

    const testResults = [{
        varName, groups: [varName], mean1: mean, std1: std, n1: n,
        t_stat, p_value, cohens_d, significance, mu, df,
        ci_95_low, ci_95_high,
        group0Values: values,
    }];

    const headersOneSample = ["Measure", "M (SD)", `Test Value (μ)`, "|<em>t</em>|", "<em>df</em>", "<em>p</em>", "<em>d</em>"];
    const rowsOneSample = testResults.map(res => {
        let pText = res.p_value.toFixed(3);
        if (res.p_value < 0.001) pText = '< .001';
        return [
            res.varName,
            `${res.mean1.toFixed(2)} (${res.std1.toFixed(2)})`,
            res.mu.toFixed(2),
            Math.abs(res.t_stat).toFixed(2),
            res.df.toFixed(0),
            pText,
            res.cohens_d.toFixed(2)
        ];
    });

    // 要約統計量のDOMを保ったまま、結果表を後ろに追加する。
    // Fortunately, most other sections are ID based and populated later or before.
    // Ideally, append childhood, but innerHTML += string is seemingly safe here as listeners are mostly on the controls which are outside results-section?
    // No, summary stats are inside.
    // However, displaySummaryStatistics is called before.
    // BETTER: Create a div and append it.

    // Actually, summary stats is in 'summary-stats-section'.
    // resultsContainer IS 'test-results-section'.
    // 'test-results-section' content is set via innerHTML = `...`.
    // So modifying it now is fine.

    // 表のHTMLを確定してから結果領域へ追加する。
    // No, I can just execute the logic.

    setTimeout(() => {
        document.getElementById('reporting-table-container-one-sample').innerHTML =
            generateAPATableHtml('ttest-one-sample-apa', 'Table 3. Results of One-Sample t-test', headersOneSample, rowsOneSample, 'Values are Mean (Standard Deviation).');
    }, 0);

    displayInterpretation(testResults, null, 'one-sample');
    displayVisualization(testResults, 'one-sample');
    document.getElementById('results-section').style.display = 'block';
}

// Interpretation Display
function displayInterpretation(testResults, groupVar, testType) {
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
        let text = "";
        const inferenceP = result.inference_p ?? result.p_value;
        if (testType === 'independent') {
            text = InterpretationHelper.interpretTTest(inferenceP, result.mean1, result.mean2, result.groups, result.cohens_d, result.varName, { includeCaution: false });
        } else if (testType === 'paired') {
            // For paired, we use [Pre, Post] as groups
            text = InterpretationHelper.interpretTTest(inferenceP, result.mean1, result.mean2, result.groups, result.cohens_d, result.varName, { includeCaution: false, comparisonType: 'paired' });
        } else if (testType === 'one-sample') {
            // One sample: Compare Mean vs Mu
            text = InterpretationHelper.interpretTTest(inferenceP, result.mean1, result.mu, [result.varName, `検定値(μ=${result.mu})`], result.cohens_d, result.varName, { includeCaution: false });
        }

        interpretationHtml += `<li style="margin-bottom: 0.5rem;">${text}</li>`;
    });
    interpretationHtml += '</ul>';

    const hasMultipleTests = testResults.length > 1 && testType !== 'one-sample';
    if (hasMultipleTests) {
        interpretationHtml += `<p style="margin: 0.75rem 0; color: #334155;"><strong>${bilingualHtml(
            'この解釈は、同時に選んだ検定全体にHolm補正を行ったp値に基づきます。未補正p値は結果表で確認できます。',
            'These interpretations use Holm-adjusted p values across the tests selected in this run. Raw p values remain in the results table.'
        )}</strong></p>`;
    }

    const hasNonSignificantResult = testResults.some(result => (result.inference_p ?? result.p_value) >= 0.05);
    let caution = '差の大きさは、効果量、95%信頼区間、グラフで見ます。';
    if (hasNonSignificantResult) {
        if (testType === 'independent') caution += ' p値が0.05以上の項目も、「2群の平均が同じ」と決まったわけではありません。';
        else if (testType === 'paired') caution += ' p値が0.05以上の項目も、「変化がない」と決まったわけではありません。';
        else caution += ' p値が0.05以上の項目も、「基準値と同じ」と決まったわけではありません。';
    }
    let cautionEn = 'Use the effect size, 95% confidence interval, and graph to judge the size of each difference.';
    if (hasNonSignificantResult) {
        if (testType === 'independent') cautionEn += ' A result with p ≥ .05 does not establish that the two group means are equal.';
        else if (testType === 'paired') cautionEn += ' A result with p ≥ .05 does not establish that there was no change.';
        else cautionEn += ' A result with p ≥ .05 does not establish that the mean equals the reference value.';
    }
    interpretationHtml += `<p style="margin: 0.75rem 0 0; color: #475569;">${bilingualHtml(caution, cautionEn)}</p>`;

    contentContainer.innerHTML = interpretationHtml;
}



function switchTestType(testType) {
    document.getElementById('independent-controls').style.display = 'none';
    document.getElementById('paired-controls').style.display = 'none';
    document.getElementById('one-sample-controls').style.display = 'none';

    if (testType === 'independent') {
        document.getElementById('independent-controls').style.display = 'block';
    } else if (testType === 'paired') {
        document.getElementById('paired-controls').style.display = 'block';
    } else if (testType === 'one-sample') {
        document.getElementById('one-sample-controls').style.display = 'block';
    }
    document.getElementById('results-section').style.display = 'none';
}

export function render(container, currentData, characteristics) {
    container.innerHTML = String.raw`
        <div class="ttest-container">
            <div class="analysis-title">
                <h3>t検定</h3>
                <p>別々のグループを比べるか、同じ人の前後を比べるか、平均を基準値と比べるかを選びます。</p>
            </div>

            <div class="collapsible-section info-sections" style="margin-bottom: 2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note">
                        <strong><i class="fas fa-lightbulb"></i> t検定 (t-Test) とは？</strong>
                        <p>「A組とB組のテストの平均点に違いがあるか？」のように、平均の違いがデータのばらつきに比べてどのくらい大きいかを調べる方法です。</p>
                    </div>
                    <h4>どういう時に使うの？</h4>
                    <ul>
                        <li><i class="fas fa-check"></i> <strong>独立な2群:</strong> 「薬を飲んだグループ」と「飲まなかったグループ」で効果を比較したいとき</li>
                        <li><i class="fas fa-check"></i> <strong>対応あり:</strong> 同じ人で「ダイエット前」と「ダイエット後」の体重を比較したいとき</li>
                        <li><i class="fas fa-check"></i> <strong>1サンプル:</strong> 「このクラスの平均点」が「全国平均（50点）」と違うか調べたいとき</li>
                    </ul>
                    <h4>結果の読み方</h4>
                    <ul>
                        <li><strong>p値:</strong> 5%水準では、p &lt; 0.05を統計上はっきりした差の目安にします。差の大きさと不確かさは、効果量や信頼区間で確認します。</li>
                        <li><strong>効果量 (d):</strong> 差の「大きさ」を表します（データの数に関係ない指標）。0.2=小、0.5=中、0.8=大 が目安です。</li>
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
                        <p>easyStatで使っている計算方法と効果量の定義です。</p>
                        <ul>
                            <li><strong>独立な2群:</strong> ウェルチのt検定 (Welch's t-test)
                                <ul>
                                    <li>等分散を仮定しません。</li>
                                    <li>統計量: \( t = \frac{\bar{X}_1 - \bar{X}_2}{\sqrt{s_1^2/n_1 + s_2^2/n_2}} \)</li>
                                    <li>自由度: ウェルチ・サタスウェイトの式で近似</li>
                                    <li>効果量 (Cohen's d): プールされた標準偏差を使用 (\( d = \frac{\bar{X}_1 - \bar{X}_2}{SD_{pooled}} \))</li>
                                </ul>
                            </li>
                            <li><strong>対応のある2群:</strong> 差分の1標本t検定
                                <ul>
                                    <li>効果量 (d): 差分の平均 / 差分の標準偏差 (\( d_z \))</li>
                                </ul>
                            </li>
                            <li><strong>1サンプル:</strong> 標本平均と検定値 \(\mu_0\) の比較
                                <ul>
                                    <li>統計量: \( t = \frac{\bar{X} - \mu_0}{s / \sqrt{n}} \) (df = n-1)</li>
                                    <li>効果量: \( d = \frac{|\bar{X} - \mu_0|}{s} \)</li>
                                </ul>
                            </li>
                            <li><strong>p値:</strong> t分布の累積分布関数 (CDF) から算出 (両側検定)</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div id="ttest-data-overview" class="info-sections" style="margin-bottom: 2rem;"></div>

            <div class="analysis-setup-panel" style="background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 2rem;">
                
                <div style="margin-bottom: 1.5rem;">
                    <h5 style="color: #2d3748; margin-bottom: 1rem;">検定タイプを選択:</h5>
                    <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
                        <label class="ttest-radio-label selected">
                            <input type="radio" name="test-type" value="independent" checked style="margin-right: 0.5rem;">
                            <strong>対応なしt検定</strong>
                            <p style="margin: 0.5rem 0 0 0; color: #6b7280; font-size: 0.9rem;">2つの独立したグループ間の平均値を比較</p>
                        </label>
                        <label class="ttest-radio-label">
                            <input type="radio" name="test-type" value="paired" style="margin-right: 0.5rem;">
                            <strong>対応ありt検定</strong>
                            <p style="margin: 0.5rem 0 0 0; color: #6b7280; font-size: 0.9rem;">同じ対象の2つの測定値を比較（前後比較など）</p>
                        </label>
                        <label class="ttest-radio-label">
                            <input type="radio" name="test-type" value="one-sample" style="margin-right: 0.5rem;">
                            <strong>1サンプルのt検定</strong>
                            <p style="margin: 0.5rem 0 0 0; color: #6b7280; font-size: 0.9rem;">標本の平均値を特定の値と比較</p>
                        </label>
                    </div>
                </div>

                <div id="independent-controls" style="display: block;">
                    <div class="comparison-fields">
                        <div id="group-var-container"></div>
                        <div id="dep-var-container">
                            <div id="dep-var-multiselect"></div>
                        </div>
                    </div>
                    <div id="independent-btn-container"></div>
                </div>
                <div id="paired-controls" style="display: none;">
                    <div style="padding: 1rem; background: #fafbfc; border-radius: 8px;">
                        <h5 style="color: #2d3748; margin-bottom: 1rem;">変数ペアを選択:</h5>
                        <div style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; margin-bottom: 1.5rem;">
                            <div id="paired-var-pre-container" style="flex: 1; min-width: 200px;"></div>
                            <span style="font-weight: bold; color: #1e90ff; font-size: 1.5rem;">→</span>
                            <div id="paired-var-post-container" style="flex: 1; min-width: 200px;"></div>
                            <button id="add-pair-btn" class="analysis-button" style="background-color: #28a745; min-width: 120px;">
                                <i class="fas fa-plus"></i> ペアを追加
                            </button>
                        </div>
                        
                        <h5 style="color: #2d3748; margin-top: 2rem; margin-bottom: 1rem;">
                            <i class="fas fa-list-ul"></i> 選択された変数ペア
                        </h5>
                        <div id="selected-pairs-list" style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 1rem; min-height: 50px; background: white;">
                            <p id="no-pairs-text" style="color: #6b7280;">ここに追加されたペアが表示されます</p>
                        </div>
                        
                        <div id="paired-btn-container" style="margin-top: 1.5rem;"></div>
                    </div>
                </div>
                <div id="one-sample-controls" style="display: none;">
                    <div id="one-sample-var-container" style="margin-bottom: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;"></div>
                    <div style="margin-bottom: 1rem; padding: 1rem; background: #fafbfc; border-radius: 8px;">
                        <label for="one-sample-mu" style="font-weight: 500;">検定値 (比較したい値):</label>
                        <input type="number" id="one-sample-mu" value="0" style="padding: 0.5rem; border: 1px solid #cbd5e0; border-radius: 4px;">
                    </div>
                    <div id="one-sample-btn-container"></div>
                </div>
            </div>
            <div id="results-section" style="display: none;">
                <div id="summary-stats-section"></div>
                <div id="test-results-section"></div>
                <div id="interpretation-section"></div>
                <div id="visualization-section"></div>
            </div>
        </div>
    `;

    renderDataOverview('#ttest-data-overview', currentData, characteristics, { initiallyCollapsed: true });

    const { numericColumns, categoricalColumns } = characteristics;

    createVariableSelector('group-var-container', categoricalColumns, 'group-var', {
        label: '<i class="fas fa-layer-group"></i> グループ変数（カテゴリ変数、2群）を選択:',
        multiple: false, placeholder: '選択してください...'
    });

    createVariableSelector('dep-var-multiselect', numericColumns, 'dep-var-multiselect-hidden', {
        label: '<i class="fas fa-check-square"></i> 従属変数を選択（複数選択可）:',
        multiple: true,
        placeholder: '変数を選択...'
    });

    createAnalysisButton('independent-btn-container', '対応なしt検定を実行', () => runIndependentTTest(currentData), { id: 'run-independent-btn' });

    // Paired t-test UI and logic
    createVariableSelector('paired-var-pre-container', numericColumns, 'paired-var-pre', {
        label: '<i class="fas fa-list-ol"></i> 観測変数（変更前など）:',
        multiple: false,
        placeholder: '変数を選択...'
    });
    createVariableSelector('paired-var-post-container', numericColumns, 'paired-var-post', {
        label: '<i class="fas fa-list-ol"></i> 測定変数（変更後など）:',
        multiple: false,
        placeholder: '変数を選択...'
    });

    let selectedPairs = [];

    const updatePairedSelectors = () => {
        const preSelect = document.getElementById('paired-var-pre');
        const postSelect = document.getElementById('paired-var-post');
        const allOptions = [...numericColumns];

        const selectedPre = preSelect.value;
        const selectedPost = postSelect.value;

        // Reset options
        Array.from(preSelect.options).forEach(opt => opt.disabled = false);
        Array.from(postSelect.options).forEach(opt => opt.disabled = false);

        // Disable selected option in the other select
        if (selectedPre) {
            const postOption = postSelect.querySelector(`option[value="${CSS.escape(selectedPre)}"]`);
            if (postOption) postOption.disabled = true;
        }
        if (selectedPost) {
            const preOption = preSelect.querySelector(`option[value="${CSS.escape(selectedPost)}"]`);
            if (preOption) preOption.disabled = true;
        }
    };

    document.getElementById('paired-var-pre').addEventListener('change', updatePairedSelectors);
    document.getElementById('paired-var-post').addEventListener('change', updatePairedSelectors);

    const renderSelectedPairs = () => {
        const listContainer = document.getElementById('selected-pairs-list');
        listContainer.innerHTML = '';

        if (selectedPairs.length === 0) {
            const noPairsText = document.createElement('p');
            noPairsText.id = 'no-pairs-text';
            noPairsText.style.color = '#6b7280';
            noPairsText.textContent = 'ここに追加されたペアが表示されます';
            listContainer.appendChild(noPairsText);
        } else {
            selectedPairs.forEach((pair, index) => {
                const pairEl = document.createElement('div');
                pairEl.className = 'selected-pair-item';
                const label = document.createElement('span');
                label.textContent = `${pair.pre} → ${pair.post}`;
                const removeButton = document.createElement('button');
                removeButton.className = 'remove-pair-btn';
                removeButton.dataset.index = String(index);
                removeButton.setAttribute('aria-label', `${pair.pre}から${pair.post}のペアを削除`);
                removeButton.title = 'ペアを削除';
                removeButton.innerHTML = '<i class="fas fa-times"></i>';
                pairEl.append(label, removeButton);
                listContainer.appendChild(pairEl);
            });
        }
    };

    document.getElementById('add-pair-btn').addEventListener('click', () => {
        const preVar = document.getElementById('paired-var-pre').value;
        const postVar = document.getElementById('paired-var-post').value;

        if (!preVar || !postVar) {
            alert('観測変数と測定変数の両方を選択してください。');
            return;
        }
        if (preVar === postVar) {
            alert('観測変数と測定変数に同じ変数は選べません。');
            return;
        }
        if (selectedPairs.some(p => p.pre === preVar && p.post === postVar)) {
            alert('この変数の組み合わせは既に追加されています。');
            return;
        }

        selectedPairs.push({ pre: preVar, post: postVar });
        document.getElementById('selected-pairs-list').dispatchEvent(new Event('change'));
        renderSelectedPairs();
    });

    document.getElementById('selected-pairs-list').addEventListener('click', (e) => {
        if (e.target.closest('.remove-pair-btn')) {
            const index = e.target.closest('.remove-pair-btn').dataset.index;
            selectedPairs.splice(index, 1);
            document.getElementById('selected-pairs-list').dispatchEvent(new Event('change'));
            renderSelectedPairs();
            const buttons = document.querySelectorAll('.remove-pair-btn');
            (buttons[index] || buttons[index - 1] || document.getElementById('paired-var-pre')).focus();
        }
    });

    createAnalysisButton('paired-btn-container', '対応ありt検定を実行', () => runPairedTTest(currentData, selectedPairs), { id: 'run-paired-btn' });

    createVariableSelector('one-sample-var-container', numericColumns, 'one-sample-var', {
        label: '<i class="fas fa-vial"></i> 検定する変数を選択:',
        multiple: false
    });
    createAnalysisButton('one-sample-btn-container', '1サンプルのt検定を実行', () => runOneSampleTTest(currentData), { id: 'run-one-sample-btn' });

    document.querySelectorAll('input[name="test-type"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            switchTestType(e.target.value);
            document.querySelectorAll('.ttest-radio-label').forEach(label => {
                label.classList.remove('selected');
            });
            e.target.closest('label').classList.add('selected');
        });
    });

    renderSelectedPairs(); // Initial render
    updatePairedSelectors(); // Initial setup of selectors

    // 初期状態の表示を「独立なサンプルのt検定」に設定
    switchTestType('independent');
}
