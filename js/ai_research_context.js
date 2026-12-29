/**
 * AI解釈補助に渡す「研究の目的」と「分析の選び方（何のために、どの分析を、なぜ選んだか）」
 */
import { getLocale } from './i18n.js';
import { ALPHA } from './utils/method_selector.js';
import { getMethodCopy, ALTERNATIVE_METHOD } from './guided/guided_copy.js';

const RESEARCH_PURPOSE_STORAGE = 'easyStat.researchPurpose';
export const RESEARCH_PURPOSE_MAX_LENGTH = 600;

const pick = (ja, en) => (getLocale() === 'en' ? en : ja);

export function readResearchPurpose() {
    try {
        return sessionStorage.getItem(RESEARCH_PURPOSE_STORAGE) || '';
    } catch {
        return '';
    }
}

function saveResearchPurpose(value) {
    try {
        if (value) sessionStorage.setItem(RESEARCH_PURPOSE_STORAGE, value);
        else sessionStorage.removeItem(RESEARCH_PURPOSE_STORAGE);
    } catch {
        // 保存できない環境では入力中の値だけを使う
    }
}

let researchPurpose = readResearchPurpose();

export function getResearchPurpose() {
    return researchPurpose.trim();
}

/**
 * AIパネルに「研究の目的・問い」の入力欄を設置する
 * @param {HTMLElement} anchor - この要素の直前に挿入する
 * @param {() => void} onChange - 入力内容が変わったときの処理（文脈の再計算など）
 */
export function installResearchPurposeField(anchor, onChange) {
    if (!anchor || document.getElementById('ai-research-purpose-field')) return;
    const field = document.createElement('div');
    field.id = 'ai-research-purpose-field';
    field.className = 'ai-research-purpose';
    field.dataset.i18nIgnore = '';

    const render = () => {
        field.innerHTML = `
            <label for="ai-research-purpose">${pick('研究の目的・問い（任意）', 'Research purpose or question (optional)')}</label>
            <textarea id="ai-research-purpose" rows="3" maxlength="${RESEARCH_PURPOSE_MAX_LENGTH}"
                aria-describedby="ai-research-purpose-help"
                placeholder="${pick('例：タブレットを使った授業で、生徒の数学の理解度が上がるかを調べたい', 'e.g. Does using tablets in class improve students\' math understanding?')}"></textarea>
            <p id="ai-research-purpose-help">${pick(
                '書いておくと、AIが結果をこの目的に照らして説明し、次に何をすべきかを提案します。名前などの個人情報は書かないでください。',
                'If provided, the AI explains the results in light of this purpose and suggests what to do next. Do not include personal information such as names.'
            )}</p>`;
        const textarea = field.querySelector('textarea');
        textarea.value = researchPurpose;
        textarea.addEventListener('input', () => {
            researchPurpose = textarea.value.slice(0, RESEARCH_PURPOSE_MAX_LENGTH);
            saveResearchPurpose(researchPurpose.trim());
            onChange?.();
        });
    };
    render();
    anchor.parentNode.insertBefore(field, anchor);
    document.addEventListener('easystat:localechange', render);
}

function summarizeCheck(check) {
    if (check.kind === 'ordinal') return { test: 'ordered_group', target: check.label, n: check.n };
    if (check.kind === 'correlation') {
        return { test: 'complete_pairs', target: check.label, n: check.n };
    }
    if (check.kind === 'normality') {
        const { result } = check;
        let target = check.label;
        if (check.isResidual) target = pick('残差', 'residuals');
        if (check.isDifference) target = pick(`差（${check.label}）`, `difference (${check.label})`);
        return {
            test: 'Shapiro-Wilk',
            target,
            n: result.n,
            W: result.ok ? Number(result.w.toFixed(3)) : null,
            p: result.ok ? Number(result.p.toPrecision(3)) : null,
            judgement: !result.ok
                ? (result.reason === 'too_many' ? 'normal_approximation' : `untestable_${result.reason}`)
                : (result.p < ALPHA ? 'not_normal' : 'normal')
        };
    }
    if (check.kind === 'levene') {
        return {
            test: 'Levene (Brown-Forsythe)',
            F: Number(check.f.toFixed(3)),
            df: [check.df1, check.df2],
            p: Number(check.p.toPrecision(3)),
            judgement: check.p < ALPHA ? 'unequal_variance' : 'equal_variance'
        };
    }
    if (check.kind === 'expected') {
        return {
            test: 'expected_counts',
            table: `${check.rows}x${check.cols}`,
            total: check.total,
            cellsBelow5: `${check.smallCells}/${check.cells}`,
            minExpected: Number(check.minExpected.toFixed(2))
        };
    }
    return null;
}

/**
 * 「何のために、どの分析を、なぜ選んだか」をAI用にまとめる
 * @param {object|null} guided - 初学者モードから来た場合の判断情報
 * @param {string} analysisTitle - 表示中の分析名
 */
export function buildAnalysisRationale(guided, analysisTitle) {
    if (!guided) {
        return {
            selectionMode: 'manual',
            note: pick(
                '利用者が分析を手動で設定しました。手法の選択が研究の目的とデータに合っているかも確認してください。',
                'The user configured this analysis manually. Also check whether the choice fits the research purpose and the data.'
            ),
            method: analysisTitle
        };
    }
    const method = getMethodCopy(guided.methodKey);
    const ordinal = guided.context?.scale === 'ordinal';
    const alternativeKey = ordinal ? null : ALTERNATIVE_METHOD[guided.methodKey];
    const correlation = guided.methodKey === 'pearson' || guided.methodKey === 'spearman';
    return {
        selectionMode: guided.isAlternative ? 'beginner_mode_alternative'
            : (correlation || ordinal) ? 'beginner_mode_selected' : 'beginner_mode_automatic',
        goal: guided.purposeLabel,
        variables: guided.context,
        method: method?.name || analysisTitle,
        reason: guided.isAlternative
            ? pick(
                `最初に使った「${getMethodCopy(guided.originalMethodKey).name}」と比較するためにこの手法でも分析しています。`,
                `This method is run for comparison with the original method, ${getMethodCopy(guided.originalMethodKey).name}.`
            )
            : method?.reason,
        decisionRule: ordinal ? pick(
            '順序だけを使って群を比べる。順位の結果から平均値の差を結論づけない。',
            'Compare groups by ranks. Do not infer a difference in means.'
        ) : correlation ? pick(
            '値の直線的な関係にはピアソン、順位に基づく単調な関係にはスピアマンを選ぶ。散布図で点の並び方と外れ値を確認する。',
            'Use Pearson for a linear relationship and Spearman for a monotone relationship based on ranks. Check the scatterplot for shape and outliers.'
        ) : ['regression', 'regression_multiple'].includes(guided.methodKey) ? pick(
            '予測に使う列と予測したい列の値がそろう行を使う。R²はこのデータへの当てはまり。原因や未使用データでの予測精度は判断できない。',
            'Use complete rows for the predictors and outcome. R² measures fit here, not causation or accuracy on unseen data.'
        ) : ['chi_square', 'fisher'].includes(guided.methodKey) ? pick(
            '表の大きさと期待度数を確認してカイ二乗検定かFisherの正確確率検定を選ぶ。',
            'Choose the chi-square or Fisher exact test using the table size and expected counts.'
        ) : pick(
            '量の比較では、Shapiro-Wilk検定で p < .05、少数、定数なら順位を使う。判定不可と非正規を区別し、p ≥ .05 で正規性を断定しない。',
            'For quantitative comparisons use ranks for Shapiro-Wilk p < .05 or untestable tiny or constant samples. Non-rejection does not prove normality.'
        ),
        assumptionChecks: (guided.checks || []).map(summarizeCheck).filter(Boolean),
        alternativeMethod: alternativeKey ? getMethodCopy(alternativeKey).name : null
    };
}
