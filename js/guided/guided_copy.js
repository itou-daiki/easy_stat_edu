/**
 * 初学者モード（おまかせ分析）の表示文言（日本語 / English）
 */
import { getLocale } from '../i18n.js';

export function pick(ja, en) {
    return getLocale() === 'en' ? en : ja;
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function formatP(p) {
    if (p === null || p === undefined || !Number.isFinite(p)) return '—';
    if (p < 0.001) return '&lt; .001';
    return p.toFixed(3).replace(/^0/, '');
}

export function getPurposes() {
    return [
        {
            key: 'compare',
            diagram: 'two',
            title: pick('平均値を比較する・順位で比べる', 'Compare averages or ranks'),
            description: pick('平均点や、満足度の順位に違いがある？', 'Compare mean scores or satisfaction ranks.')
        },
        {
            key: 'relation',
            diagram: 'scatter',
            title: pick('2つの数値の関係を調べる', 'Relationship between two numbers'),
            description: pick('睡眠時間とスマホ時間に関係はある？', 'Is sleep related to phone use?')
        },
        {
            key: 'proportion',
            diagram: 'count',
            title: pick('人数・割合の偏りを調べる', 'Compare counts and proportions'),
            description: pick('運動部の人の割合はクラスで違う？', 'Does the share of sports club members vary by class?')
        },
        {
            key: 'predict',
            diagram: 'number',
            title: pick('数値から数値を予測する', 'Predict a number from another'),
            description: pick('家庭学習時間から数学の点数を予測できる？', 'Can study time help predict math scores?')
        },
        {
            key: 'overview',
            diagram: 'distribution',
            title: pick('データの全体像を見る', 'Get an overview of the data'),
            description: pick('数学の点数はどのあたりに集中している？', 'Where do most math scores fall?')
        }
    ];
}

export function getDesigns() {
    return [
        {
            key: 'independent',
            title: pick('別々の人たちを比べる（対応なし）', 'Different people (independent)'),
            description: pick('比べる値が、それぞれ別の人から取られている', 'Each value comes from a different person'),
            example: pick('例：男子と女子の点数、1組・2組・3組の点数', 'e.g. scores of boys vs girls, class 1/2/3'),
            sample: {
                caption: pick('データの形：「グループを表す列」がある', 'Data shape: there is a group column'),
                headers: [pick('名前', 'Name'), pick('クラス', 'Class'), pick('点数', 'Score')],
                rows: [['Aさん', '1組', '72'], ['Bさん', '2組', '65'], ['Cさん', '1組', '80']]
            }
        },
        {
            key: 'paired',
            title: pick('同じ人を2回以上測って比べる（対応あり）', 'Same people measured twice or more (paired)'),
            description: pick('1人が、比べる値を2つ以上もっている', 'Each person has two or more values'),
            example: pick('例：同じ生徒の事前テストと事後テスト', 'e.g. the same students\' pre-test and post-test'),
            sample: {
                caption: pick('データの形：1人1行で、比べる値が別々の列に並ぶ', 'Data shape: one row per person, values in separate columns'),
                headers: [pick('名前', 'Name'), pick('事前', 'Pre'), pick('事後', 'Post')],
                rows: [['Aさん', '60', '72'], ['Bさん', '55', '65'], ['Cさん', '70', '80']]
            }
        }
    ];
}

/** 「対応あり・なし」の説明 */
export function getDesignExplanation() {
    return {
        summary: pick('「対応あり」「対応なし」とは？ 迷ったときの見分け方', 'What do "paired" and "independent" mean? How to tell'),
        paragraphs: [
            pick(
                '<strong>対応なし</strong>：比べる値が別々の人から取られているデータです。たとえば「男子の点数」と「女子の点数」は、それぞれ違う人の値です。',
                '<strong>Independent</strong>: the values being compared come from different people, e.g. boys\' scores vs girls\' scores.'
            ),
            pick(
                '<strong>対応あり</strong>：同じ人（同じもの）から2回以上取った値を比べるデータです。たとえば「授業前」と「授業後」の点数は、同じ生徒の値どうしがペアになっています。',
                '<strong>Paired</strong>: two or more values are taken from the same person, e.g. each student\'s score before and after a lesson.'
            ),
            pick(
                '<strong>なぜ区別するの？</strong> 対応ありでは、一人ひとりの「変化（差）」を見ることができるので、もともとの得意・不得意といった個人差の影響を取り除いて比べられます。区別を間違えると、正しい結論が出ません。',
                '<strong>Why does it matter?</strong> With paired data you can look at each person\'s change, which removes individual differences. Choosing the wrong one gives misleading results.'
            )
        ],
        tips: [
            pick('同じ人が、比べたい値を2つ以上もっている → 対応あり', 'The same person has two or more values to compare → paired'),
            pick('「クラス」「性別」など、グループを表す列で人を分けて比べる → 対応なし', 'People are split by a group column such as class or gender → independent'),
            pick('欠席で回答数が違っても、同じ人の前後を照合できれば対応あり。片方が空欄でも行を詰めません。', 'Even with absences, match each person across columns. Leave blanks in place.')
        ]
    };
}

/** 選び方の表の下に置く用語の説明 */
export function getTermExplanations(purpose) {
    const normal = {
        term: pick('正規分布', 'Normal distribution'),
        text: pick('平均のあたりに値が最も多く、左右対称になだらかに減っていく「山型」の分布です。t検定や分散分析は、データがこの形に近いことを前提にしています。',
            'A symmetric, bell-shaped distribution with most values near the mean. t-tests and ANOVA assume data close to this shape.')
    };
    const normalityTest = {
        term: pick('正規性の検定', 'Normality test'),
        text: pick('Shapiro-Wilk 検定で正規分布からのずれを調べます。p が .05 未満なら順位を使う方法を案内します。少人数ではずれを見つけにくいため、図も確かめましょう。',
            'Shapiro-Wilk checks for departures from normality. We suggest ranks for p < .05. Small samples can hide departures, so inspect the graph too.')
    };
    const expected = {
        term: pick('期待度数', 'Expected count'),
        text: pick('「2つの項目に関係がまったくない」と仮定したときに、それぞれのマスに入ると予想される人数です。これが小さいマスが多いと、カイ二乗検定の結果が不正確になります。',
            'The count expected in each cell if the two variables were unrelated. When many are small, the chi-square test becomes inaccurate.')
    };
    const residual = {
        term: pick('残差', 'Residual'),
        text: pick('実際の値と、式で予測した値とのずれです。', 'The gap between an actual value and the predicted value.')
    };
    if (purpose === 'proportion') return [expected];
    if (purpose === 'predict') return [residual, normal];
    if (purpose === 'compare') return [normal, normalityTest];
    if (purpose === 'relation') return [
        {
            term: pick('直線的な関係', 'Linear relationship'),
            text: pick('散布図の点が、右上がりか右下がりの直線の近くに並ぶ関係です。',
                'The points in the scatterplot tend to follow a straight line up or down.')
        },
        {
            term: pick('単調な関係', 'Monotone relationship'),
            text: pick('一方が大きくなるほど、もう一方も大きくなるか、小さくなる傾向です。曲がっていても、途中で向きが変わらなければ含みます。',
                'As one value increases, the other tends to increase or decrease. The trend can bend as long as it does not reverse direction.')
        }
    ];
    return [];
}

/** 各手法の名前と、選ばれた理由 */
export function getMethodCopy(methodKey) {
    const copy = {
        welch_t: {
            name: pick('対応のないt検定（Welch）', "Independent t-test (Welch)"),
            reason: pick(
                '2群の平均値を比べます。点数の散らばりが群によって違っても使えるWelchの方法です。',
                'Welch’s test compares two means and allows different group variances.'
            )
        },
        mann_whitney: {
            name: pick('マン・ホイットニーのU検定', 'Mann-Whitney U test'),
            reason: pick(
                '2群の値を一緒に小さい順に並べ、どちらの群に高い順位が多いかを調べます。平均値の差を検定する方法ではありません。',
                'Pool the two groups and compare their ranks. This tests distributions, not a difference in means.'
            )
        },
        anova: {
            name: pick('一要因分散分析（ANOVA）', 'One-way ANOVA'),
            reason: pick(
                '3群以上の平均値を比べます。散らばりの違いと、どの群どうしに差があるかも確認しましょう。',
                'Compare means across three or more groups. Inspect spreads and pairwise comparisons.'
            )
        },
        kruskal: {
            name: pick('クラスカル・ウォリス検定', 'Kruskal-Wallis test'),
            reason: pick(
                '3群以上の値を一緒に並べ、順位の分布を比べます。',
                'Pool three or more groups and compare their rank distributions.'
            )
        },
        paired_t: {
            name: pick('対応のあるt検定', 'Paired t-test'),
            reason: pick(
                '同じ行の2つの値を引き、一人ひとりの差の平均が0と違うかを調べます。',
                'Test whether the mean of the within-person differences differs from zero.'
            )
        },
        wilcoxon: {
            name: pick('ウィルコクソンの符号付順位検定', 'Wilcoxon signed-rank test'),
            reason: pick(
                '一人ひとりの差の向きと大きさの順位を使います。差の分布が左右対称かも確かめましょう。',
                'Rank the absolute differences and use their signs. Check symmetry of the differences.'
            )
        },
        rm_anova: {
            name: pick('一要因分散分析（対応あり・反復測定）', 'Repeated-measures ANOVA'),
            reason: pick(
                '全ての回に値がある人に絞り、3回以上の平均値を比べます。',
                'Compare means across three or more occasions using complete rows.'
            )
        },
        wilcoxon_multi: {
            name: pick('ウィルコクソンの符号付順位検定（多重比較・Holm補正）', 'Wilcoxon signed-rank tests (Holm-corrected)'),
            reason: pick(
                '2回ずつ、両方に値のある行で差の向きと大きさの順位を比べます。複数回の検定にはHolm補正を使います。',
                'Compare signed ranks on complete pairs for each comparison and adjust with Holm’s method.'
            )
        },
        pearson: {
            name: pick('ピアソンの相関係数', 'Pearson correlation'),
            reason: pick(
                '値どうしの直線的な関係を測るために、ピアソンの相関係数を使います。散布図で、点の並びが曲がっていないか、外れ値に左右されていないかを確認しましょう。',
                'Pearson correlation measures a linear relationship between values. Check the scatterplot for bends and influential outliers.'
            )
        },
        spearman: {
            name: pick('スピアマンの順位相関係数', 'Spearman rank correlation'),
            reason: pick(
                '一方が増えると他方も増える、または減るという単調な関係を測るために、各列の順位を使います。散布図で、途中で増減の向きが変わっていないかを確認しましょう。',
                'Spearman correlation uses ranks to measure a monotone relationship. Check the scatterplot to see whether the trend changes direction.'
            )
        },
        chi_square: {
            name: pick('カイ二乗検定', 'Chi-square test'),
            reason: pick(
                '期待度数（偏りがない場合に予想される人数）が十分に大きいので、「カイ二乗検定」を使います。',
                'Expected counts are large enough, so the chi-square test is used.'
            )
        },
        fisher: {
            name: pick('フィッシャーの正確確率検定', "Fisher's exact test"),
            reason: pick(
                '期待度数が小さいセルがあり、カイ二乗検定では結果が不正確になるおそれがあるので、「フィッシャーの正確確率検定」を使います。',
                "Some expected counts are small, which makes the chi-square test unreliable, so Fisher's exact test is used."
            )
        },
        regression: {
            name: pick('単回帰分析', 'Simple linear regression'),
            reason: pick(
                '1つの数値からもう1つの数値を予測する式を作るので、「単回帰分析」を使います。',
                'One number is used to predict another, so simple linear regression is used.'
            )
        },
        regression_multiple: {
            name: pick('重回帰分析', 'Multiple regression'),
            reason: pick(
                '2つ以上の数値から1つの数値を予測するので、「重回帰分析」を使います。ほかの列の影響をそろえたうえで、それぞれの列と結果の関係の強さがわかります。',
                'Two or more numbers are used to predict one, so multiple regression is used. It shows how each predictor relates to the outcome while holding the others constant.'
            )
        }
    };
    return copy[methodKey];
}

/** 判断を逆にした場合の手法（「もう一方の方法でも確かめる」用） */
export const ALTERNATIVE_METHOD = {
    welch_t: 'mann_whitney',
    mann_whitney: 'welch_t',
    anova: 'kruskal',
    kruskal: 'anova',
    paired_t: 'wilcoxon',
    wilcoxon: 'paired_t',
    rm_anova: 'wilcoxon_multi',
    wilcoxon_multi: 'rm_anova',
    pearson: 'spearman',
    spearman: 'pearson',
    chi_square: 'fisher',
    fisher: 'chi_square'
};

export const METHOD_ANALYSIS_TYPE = {
    welch_t: 'ttest',
    mann_whitney: 'mann_whitney',
    anova: 'anova_one_way',
    kruskal: 'kruskal_wallis',
    paired_t: 'ttest',
    wilcoxon: 'wilcoxon_signed_rank',
    rm_anova: 'anova_one_way',
    wilcoxon_multi: 'wilcoxon_signed_rank',
    pearson: 'correlation',
    spearman: 'correlation',
    chi_square: 'chi_square',
    fisher: 'fisher_exact',
    regression: 'regression_simple',
    regression_multiple: 'regression_multiple',
    eda: 'eda'
};

export function getErrorMessage(code) {
    const messages = {
        no_data: pick('ファイル、表入力、デモのいずれかでデータを読み込んでください。', 'Open a file, enter a table or choose a demo to load data.'),
        need_vars: pick('必要な列をすべて選んでください。', 'Please choose all required columns.'),
        too_few_groups: pick('グループが1つしかありません。2つ以上のグループがある列を選んでください。', 'Only one group was found. Choose a column with two or more groups.'),
        group_too_small: pick('人数が1人以下のグループがあります。各グループに2人以上必要です。', 'Some groups have fewer than two people. Each group needs at least two.'),
        too_few_vars: pick('比べる列を2つ以上選んでください。', 'Choose at least two columns to compare.'),
        too_few_rows: pick('すべての列に値がそろっている人（行）が少なすぎます。', 'Too few rows have values in all selected columns.'),
        need_two_vars: pick('異なる2つの列を選んでください。', 'Choose two different columns.'),
        too_few_categories: pick('それぞれの列に2種類以上の値が必要です。', 'Each column needs at least two different values.'),
        constant_x: pick('予測に使う列の値がすべて同じです。', 'The predictor column has the same value in every row.'),
        collinear: pick('予測に使う列どうしがほとんど同じ動きをしているため、式を求められません。列を減らしてください。', 'The predictors move together almost perfectly, so the equation cannot be estimated. Remove a predictor.'),
        constant_var: pick('両方に値がある行を比べると、一方の列がすべて同じ値になるため、相関係数を計算できません。', 'One column is constant in the complete pairs, so its correlation is undefined.')
    };
    return messages[code] || pick('この組み合わせでは分析できませんでした。', 'This combination could not be analyzed.');
}

/**
 * 「選び方の表」：実行前に、どんな条件でどの手法になるかを示す
 * @returns {{check: string, headers: string[], rows: string[][]}|null}
 */
export function getSelectionGuide(purpose, design, scale) {
    const normalHeaders = [
        '',
        pick('ずれを検出せず', 'No departure detected'),
        pick('ずれあり・少数等で判定不可', 'Departure or too few values')
    ];
    const normalityCheck = pick('正規性の検定（Shapiro-Wilk検定）', 'Normality test (Shapiro-Wilk)');
    const name = key => getMethodCopy(key).name;

    if (purpose === 'compare' && scale === 'ordinal') {
        if (design === 'paired') return {
            check: pick('同じ質問の前後を選び、数字の向きがそろっているか確認します。', 'Choose the same item twice with the same coding direction.'),
            headers: ['', pick('見るところ', 'Read')],
            rows: [[pick('同じ人の2回', 'Paired'), pick('上がった・同じ・下がった件数', 'Counts up, same, down')]]
        };
        return {
            check: pick('段階の間隔が等しいとは仮定せず、順序を使います。', 'Use order without assuming equally spaced categories.'),
            headers: ['', pick('順位で比べる', 'Compare ranks')],
            rows: [[pick('2グループ', '2 groups'), name('mann_whitney')], [pick('3グループ以上', '3+ groups'), name('kruskal')]]
        };
    }
    if (purpose === 'compare' && design === 'independent') {
        return {
            check: pick(`グループごとに${normalityCheck}を行います`, `${normalityCheck} for each group`),
            headers: normalHeaders,
            rows: [
                [pick('2グループ', '2 groups'), name('welch_t'), name('mann_whitney')],
                [pick('3グループ以上', '3+ groups'), name('anova'), name('kruskal')]
            ]
        };
    }
    if (purpose === 'compare' && design === 'paired') {
        return {
            check: pick(`2回の場合は差に、3回以上の場合は各回に${normalityCheck}を行います`,
                `${normalityCheck} on the differences (2 times) or on each time (3+ times)`),
            headers: normalHeaders,
            rows: [
                [pick('2回', '2 times'), name('paired_t'), name('wilcoxon')],
                [pick('3回以上', '3+ times'), name('rm_anova'), name('wilcoxon_multi')]
            ]
        };
    }
    if (purpose === 'relation') {
        return {
            check: pick('調べたい関係に合わせて選びます。結果の散布図で、点の並び方と外れ値を確認しましょう。U字型の関係では、どちらの係数も0に近くなることがあります。',
                'Choose the relationship you want to measure. Check the scatterplot for shape and outliers. Both coefficients may be close to zero for a U-shaped pattern.'),
            headers: ['', pick('値の直線的な関係', 'Linear relationship'), pick('順位の単調な関係', 'Monotone relationship')],
            rows: [[pick('数値 × 数値', 'Number × number'), name('pearson'), name('spearman')]]
        };
    }
    if (purpose === 'proportion') {
        return {
            check: pick('期待度数（偏りがない場合に予想される人数）を計算します', 'Expected counts are calculated'),
            headers: ['', pick('期待度数が十分', 'Large enough'), pick('期待度数が小さいセルがある', 'Some are small')],
            rows: [[pick('カテゴリ × カテゴリ', 'Category × category'), name('chi_square'), name('fisher')]]
        };
    }
    if (purpose === 'predict') {
        return {
            check: pick('予測のずれ（残差）の正規性も確認します', 'Normality of residuals is also checked'),
            headers: ['', pick('使う手法', 'Method')],
            rows: [
                [pick('予測に使う列が1つ', 'One predictor'), name('regression')],
                [pick('予測に使う列が2つ以上', 'Two or more predictors'), name('regression_multiple')]
            ]
        };
    }
    return null;
}
