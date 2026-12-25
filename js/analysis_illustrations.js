import { blue, rust, ink, teal, rule, svg, line, box, dot, label, repeat, join } from './method_diagrams.js';

// All figures use small, fixed teaching examples. No uploaded rows or fitted results.
function examples(method, t) {
    const text = (x, y, value, color = ink) => label(x, y, value, color, 15);
    const arrow = (x, y) => line(x - 17, y, x + 17, y, blue, 2.5) +
        line(x + 9, y - 7, x + 17, y, blue, 2.5) + line(x + 9, y + 7, x + 17, y, blue, 2.5);
    const pair = (left, right) => text(86, 95, left) + arrow(180, 90) + text(275, 95, right, blue);
    const bars = (values, unit = '', groups = false) => join(values, (v, i) => {
        const w = 268 / values.length;
        const h = v * 62 / Math.max(...values);
        const x = 46 + w * i;
        return box(x + 3, 134 - h, w - 6, h, i === values.indexOf(Math.max(...values)) ? rust : blue) +
            text(x + w / 2, 128 - h, v + unit) +
            (groups ? text(x + w / 2, 122, 'ABC'[i] + t('組', ''), 'white') : '');
    });
    const scores = (values, name, y, color) => text(50, y, name, color) +
        join(values, (v, i) => text(values[0] === '' ? 190 + 78 * (i - 1) : 141 + 76 * i, y, v));
    const chart = (a, b, c) => [a, b, c];
    switch (method) {
        case 'analysis_support':
            return chart(t('例　どの分析を選ぶ？', 'Example · Choose a method'),
                pair(t('2組の平均点', 'Two means'), t('t検定', 't test')),
                t('比べたいものから手法を探す', 'Start with the question.'));
        case 'data_processing':
            return chart(t('例　空欄を平均で補う', 'Example · Fill a missing score'),
                scores([60, '－', 80], t('元の値', 'Before'), 72, ink) +
                scores([60, 70, 80], t('補った後', 'After'), 115, blue),
                t('60と80の平均は70', 'The mean of 60 and 80 is 70.'));
        case 'data_merge':
            return chart(t('例　同じIDで表をつなぐ', 'Example · Match IDs'),
                text(86, 70, 'A01      60') + text(86, 110, 'A01      80') +
                arrow(173, 85) + text(270, 91, 'A01   60   80', blue),
                t('別々の表の点数を1行にまとめる', 'Two scores in one row.'));
        case 'factor_score':
            return chart(t('例　3問の回答をまとめる', 'Example · Average three items'),
                pair('3,  4,  5', t('平均 4', 'Mean 4')),
                t('合計12を質問数の3で割る', 'Divide the sum, 12, by 3.'));
        case 'eda':
            return chart(t('例　点数が集中するのは？', 'Example · Where are most scores?'),
                bars([1, 3, 6, 4, 2], t('人', '')) + line(46, 135, 314, 135),
                t('低い点数　←　16人の分布　→　高い点数', 'Lower scores ← 16 students → Higher'));
        case 'ttest':
        case 'anova_one_way':
        case 'anova_two_way': {
            const twoWay = method === 'anova_two_way';
            const values = method === 'ttest' ? [60, 75] : [60, 75, 69];
            if (twoWay) return chart(t('例　学年と勉強法の組み合わせ', 'Example · Grade and study method'),
                scores(['', t('方法A', 'A'), t('方法B', 'B')], '', 56, ink) +
                scores(['', 60, 75], t('1年', 'Year 1'), 92, blue) + scores(['', 68, 70], t('2年', 'Year 2'), 128, teal),
                t('方法による平均点の差は学年で変わる？', 'Does the gap depend on grade?'));
            return chart(t('例　クラス別の平均点', 'Example · Mean by class'),
                bars(values, t('点', ''), true), t(values.length === 2 ? 'A組とB組の平均点の差は15点' : 'どの組の平均点が一番高い？',
                    values.length === 2 ? 'A and B differ by 15 points.' : 'Which class has the highest mean?'));
        }
        case 'mann_whitney':
        case 'kruskal_wallis': {
            const groups = method === 'mann_whitney' ? ['A','B','A','A','B','B'] : ['A','C','B','B','C','C'];
            return chart(t('例　全員を小さい順に並べる', 'Example · Rank everyone together'),
                join(groups, (group, i) => text(55 + 50 * i, 72, group, { A: blue, B: rust, C: teal }[group]) +
                    text(55 + 50 * i, 110, i + 1 + t('位', ''))),
                t('どの組が大きい値をとりやすい？', 'Which group tends to have larger values?'));
        }
        case 'wilcoxon_signed_rank':
            return chart(t('例　同じ人の前後の差', 'Example · Paired differences'),
                scores(['+5', '−3', '+9'], t('差', 'Change'), 74, ink) +
                scores([2, 1, 3], t('順位', 'Rank'), 115, blue),
                t('差の大きさを順位にして符号も見る', 'Rank the magnitudes and use the signs.'));
        case 'mcnemar':
            return chart(t('例　回答が変わった人は？', 'Example · Who changed their answer?'),
                text(126, 72, t('いいえ → はい', 'No → Yes')) + text(265, 72, t('8人', '8'), blue) +
                text(126, 115, t('はい → いいえ', 'Yes → No')) + text(265, 115, t('2人', '2'), rust),
                t('変化した向きごとに人数を比べる', 'Compare the two directions of change.'));
        case 'chi_square':
        case 'cross_tabulation':
        case 'fisher_exact': {
            const small = method === 'fisher_exact';
            return chart(t('例　部活動に参加した人数', 'Example · Club participation'),
                text(190, 56, t('参加', 'Yes')) + text(268, 56, t('不参加', 'No')) +
                line(54, 65, 306, 65) + line(139, 39, 139, 138) +
                scores(['', small ? 4 : 12, small ? 1 : 8], t('A組', 'A'), 92, blue) +
                scores(['', small ? 2 : 6, small ? 3 : 14], t('B組', 'B'), 125, teal),
                t('クラスごとに参加の割合を比べる', 'Compare proportions across classes.'));
        }
        case 'correlation':
        case 'regression_simple': {
            const predict = method === 'regression_simple';
            const x = i => 76 + i * 27;
            return chart(predict ? t('例　面積から価格を予測', 'Example · Predict price from area')
                : t('例　勉強時間と点数の関係', 'Example · Study time and scores'),
                line(65, 45, 65, 137, ink) + line(65, 137, 310, 137, ink) +
                text(32, 72, predict ? t('価格', 'Price') : t('点数', 'Score')) +
                (predict ? line(69, 132, 304, 43, blue, 3) + line(230, 137, 230, 71, rust, 2, '4 3') + dot(230, 71, rust, 5) : '') +
                join([119, 130, 97, 90, 103, 75, 59, 72, 44], (y, i) => dot(x(i), y, predict ? ink : blue, 4)),
                predict ? t('面積を決め、直線上の価格を読む', 'Read the price on the line for that area.')
                    : t('点1つが1人分。右ほど勉強時間が長い', 'Study time →  One dot per student.'));
        }
        case 'regression_multiple':
        case 'logistic_regression': {
            const pass = method === 'logistic_regression';
            return chart(t('例　複数の手がかりで予測', 'Example · Use several predictors'),
                text(80, 72, pass ? t('勉強時間', 'Study time') : t('面積', 'Area')) +
                text(80, 113, pass ? t('模試の点数', 'Test score') : t('築年数', 'Age')) +
                line(133, 67, 165, 88, blue) + line(133, 108, 165, 88, blue) + arrow(182, 88) +
                text(277, 94, pass ? t('合格の確率', 'Pass probability') : t('住宅価格', 'Price'), rust),
                pass ? t('合格する確率を0〜1で表す', 'Probabilities range from 0 to 1.')
                    : t('面積と築年数を一緒に使う', 'Use area and age together.'));
        }
        case 'factor_analysis':
        case 'pca': {
            const factor = method === 'factor_analysis';
            return chart(factor ? t('例　回答に共通する因子', 'Example · A shared factor')
                : t('例　3つの得点を要約', 'Example · Summarize three scores'),
                repeat(3, i => text(78, 58 + i * 37, factor ? 'Q' + (i + 1) : ['A', 'B', 'C'][i]) +
                    line(110, 53 + 37 * i, 224, 90, blue, 2)) +
                text(268, 95, factor ? t('因子', 'Factor') : t('主成分', 'Component'), teal),
                factor ? t('似た答え方の背後に何がある？', 'What could explain similar answers?')
                    : t('元の得点を重みづけして足す', 'Combine scores with weights.'));
        }
        case 'time_series': {
            const values = [85, 50, 60, 110, 95, 130];
            return chart(t('例　図書の貸出冊数', 'Example · Monthly library loans'),
                join(values, (value, i) => {
                    const x = 49 + 52 * i, y = 162 - value * .8;
                    return (i ? line(x - 52, 162 - values[i - 1] * .8, x, y, teal, 2) : '') + dot(x, y, teal) + text(x, y - 10, value);
                }), t('4月から9月までの変化を見る', 'Follow the trend from April to September.'));
        }
        case 'text_mining':
            return chart(t('例　感想に出てきた言葉', 'Example · Words in comments'),
                join([t('実験', 'Lab'), t('発見', 'Find'), t('予想', 'Guess')], (word, i) =>
                    text(51, 62 + i * 34, word) + box(100, 48 + i * 34, (8 - i * 3) * 23, 16, blue) +
                    text(311, 62 + i * 34, 8 - i * 3)),
                t('言葉ごとに登場した回数を比べる', 'Compare how often each word appears.'));
    }
}

export function analysisIllustration(method, original, english) {
    const t = (ja, en) => english ? en : ja;
    const [title, drawing, caption] = examples(method, t);
    const picture = svg(360, 180, label(180, 24, title, ink, 16) + drawing +
        label(180, 163, caption, ink, 13), title + '. ' + caption);
    const figure = document.createElement('figure');
    figure.className = 'analysis-visual-hero';
    figure.dataset.i18nIgnore = '';
    figure.innerHTML = `
        <button type="button" class="example-zoom" aria-haspopup="dialog">
            ${picture}
            <span><i class="fas fa-expand" aria-hidden="true"></i> ${t('説明図を拡大', 'Enlarge example')}</span>
        </button>
        <dialog class="analysis-example" aria-label="${title}">
            <form method="dialog"><button autofocus>${t('閉じる', 'Close')}</button></form>
            <div class="example-scroll" tabindex="0">${picture}</div>
            <small>${t('図を左右に動かせます。','Scroll sideways to see the full example.')}</small>
            ${!english && original ? `<a href="${original}" target="_blank" rel="noopener">詳しい解説図を別タブで開く</a>` : ''}
        </dialog>`;
    const dialog = figure.querySelector('dialog');
    figure.querySelector('.example-zoom').addEventListener('click', () => dialog.showModal());
    return figure;
}
