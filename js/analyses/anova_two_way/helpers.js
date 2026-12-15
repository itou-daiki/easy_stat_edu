/**
 * @fileoverview 二元配置分散分析のヘルパー関数
 * @module anova_two_way/helpers
 */
import { comparisonBrackets } from '../../utils/comparison_brackets.js';
import { getSignificanceSymbol } from '../constants.js';

/**
 * データから指定変数のユニークなレベルを取得
 * @param {Object[]} data - データ配列
 * @param {string} varName - 変数名
 * @returns {Array} ソートされたユニークなレベルの配列
 */
export function getLevels(data, varName) {
    return [...new Set(data.map(d => d[varName]))].filter(v => v != null).sort();
}

/**
 * Welch's t検定を実行
 * @param {number[]} vals1 - グループ1のデータ
 * @param {number[]} vals2 - グループ2のデータ
 * @returns {{t: number, df: number, p: number}} t値、自由度、p値
 */
export function runWelchTTest(vals1, vals2) {
    const n1 = vals1.length;
    const n2 = vals2.length;
    const m1 = jStat.mean(vals1);
    const m2 = jStat.mean(vals2);
    const s1 = jStat.stdev(vals1, true);
    const s2 = jStat.stdev(vals2, true);
    const v1 = s1 * s1;
    const v2 = s2 * s2;

    const se = Math.sqrt(v1 / n1 + v2 / n2);
    const t = (m1 - m2) / se;
    const dfNum = Math.pow(v1 / n1 + v2 / n2, 2);
    const dfDen = Math.pow(v1 / n1, 2) / (n1 - 1) + Math.pow(v2 / n2, 2) / (n2 - 1);
    const df = dfNum / dfDen;
    const p = jStat.studentt.cdf(-Math.abs(t), df) * 2;
    return { t, df, p };
}

/**
 * 単純主効果検定を実行
 * @param {Object[]} validData - 有効なデータ
 * @param {string} factor1 - 要因1（凡例）
 * @param {string} factor2 - 要因2（X軸）
 * @param {string} depVar - 従属変数
 * @param {string} designType - デザインタイプ ('independent' または 'mixed')
 * @param {string[]} withinVars - 被験者内変数（混合計画の場合）
 * @returns {Object[]} 有意なペアの配列
 */
export function performSimpleMainEffectTests(validData, factor1, factor2, depVar, designType, withinVars = []) {
    const sigPairs = [];
    let levels2;

    if (designType === 'independent') {
        levels2 = getLevels(validData, factor2);

        levels2.forEach((l2, i) => {
            const dataAtL2 = validData.filter(d => d[factor2] === l2);
            const groups = getLevels(dataAtL2, factor1);
            if (groups.length < 2) return;

            const numComparisons = (groups.length * (groups.length - 1)) / 2;

            for (let gA = 0; gA < groups.length; gA++) {
                for (let gB = gA + 1; gB < groups.length; gB++) {
                    const groupA = groups[gA];
                    const groupB = groups[gB];

                    const valsA = dataAtL2.filter(d => d[factor1] === groupA).map(d => d[depVar]);
                    const valsB = dataAtL2.filter(d => d[factor1] === groupB).map(d => d[depVar]);

                    if (valsA.length < 2 || valsB.length < 2) continue;

                    const tRes = runWelchTTest(valsA, valsB);
                    const pAdj = Math.min(1, tRes.p * numComparisons);

                    if (pAdj < 0.1) {
                        sigPairs.push({
                            xIndex: i,
                            g1: groupA,
                            g2: groupB,
                            p: pAdj
                        });
                    }
                }
            }
        });

    } else if (designType === 'mixed') {
        levels2 = withinVars;

        levels2.forEach((l2, i) => {
            const groups = getLevels(validData, factor1);
            if (groups.length < 2) return;

            const numComparisons = (groups.length * (groups.length - 1)) / 2;

            for (let gA = 0; gA < groups.length; gA++) {
                for (let gB = gA + 1; gB < groups.length; gB++) {
                    const groupA = groups[gA];
                    const groupB = groups[gB];

                    const valsA = validData.filter(d => d[factor1] === groupA).map(d => d[l2]);
                    const valsB = validData.filter(d => d[factor1] === groupB).map(d => d[l2]);

                    if (valsA.length < 2 || valsB.length < 2) continue;

                    const tRes = runWelchTTest(valsA, valsB);
                    const pAdj = Math.min(1, tRes.p * numComparisons);

                    if (pAdj < 0.1) {
                        sigPairs.push({
                            xIndex: i,
                            g1: groupA,
                            g2: groupB,
                            p: pAdj
                        });
                    }
                }
            }
        });
    }

    return sigPairs;
}

/**
 * グループ化プロットの有意差ブラケットを生成
 * @param {Object[]} sigPairs - 有意なペアの配列
 * @param {Array} levels1 - 凡例のレベル
 * @param {Array} levels2 - X軸のレベル
 * @param {Object} cellStats - セル統計量
 * @param {Object} options - 箱ひげ図では生データの範囲を使い、0を基準にしない
 * @returns {{shapes: Object[], annotations: Object[], recommendedMinY: number, recommendedMaxY: number}}
 */
export function generateBracketsForGroupedPlot(sigPairs, levels1, levels2, cellStats, options = {}) {
    const useRawValues = options.useRawValues === true;
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const level1 of levels1) {
        for (const level2 of levels2) {
            const cell = cellStats[level1][level2];
            if (useRawValues && cell.values?.length) {
                for (const value of cell.values) {
                    if (!Number.isFinite(value)) continue;
                    minimum = Math.min(minimum, value);
                    maximum = Math.max(maximum, value);
                }
            } else {
                const error = cell.n > 1 ? cell.std / Math.sqrt(cell.n) : 0;
                minimum = Math.min(minimum, cell.mean - error);
                maximum = Math.max(maximum, cell.mean + error);
            }
        }
    }

    // With a 20% gap, Plotly places all series within the middle 80% of a category.
    const position = (index, group) => {
        const series = levels1.findIndex(level => String(level) === String(group));
        if (!Number.isInteger(index) || index < 0 || index >= levels2.length || series < 0) return;
        return index - 0.4 + (series + 0.5) * 0.8 / levels1.length;
    };
    const comparisons = sigPairs.map(pair => ({
        x1: position(pair.xIndex, pair.g1),
        x2: position(pair.xIndex, pair.g2),
        text: getSignificanceSymbol(pair.p)
    }));
    return comparisonBrackets(comparisons, minimum, maximum, options);
}
