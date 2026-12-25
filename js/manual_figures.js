// Figures are drawn from lesson examples, never from a student's uploaded table.
// Every plotted value also has a label, a text alternative or a worked example.
const blue = '#1169b2',
    rust = '#b1430b',
    ink = '#183654',
    teal = '#00756a',
    rule = '#b7cada';
const svg = (w, h, content, desc) =>
    `<svg viewBox="0 0 ${w} ${h}" ${desc ? `role="img" aria-label="${desc}"` : 'aria-hidden="true"'}>${content}</svg>`;
const line = (x, y, u, v, c = rule, d = 1.5, dash = '') =>
    `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${c}" stroke-width="${d}" stroke-dasharray="${dash}"/>`;
const box = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const dot = (x, y, c = blue, r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const label = (x, y, value, c = ink, size = 13, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="700" font-size="${size}" fill="${c}">${value}</text>`;
const repeat = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join('');
const join = (items, render) => items.map(render).join('');
const arrow = '<span class="picture-arrow" aria-hidden="true">→</span>';
const link = (id, title) => `<a href="#${id}">${title}</a>`;
const note = (text) => `<p class="figure-note">${text}</p>`;
const pair = (a, b) => `<div class="picture-pair"><div>${a}</div><div>${b}</div></div>`;
const flow = (items) => `<div class="picture-flow">${items.map((item) => `<div>${item}</div>`).join(arrow)}</div>`;
const meter = (n, total, alt = false) =>
    `<div class="picture-meter" aria-hidden="true"><span style="width:${(100 * n) / total}%;background:${alt ? rust : blue}"></span></div>`;

function table(title, cols, data, selected = -1) {
    return `<table class="picture-grid"><caption>${title}</caption><thead><tr>${join(cols, (x) => `<th scope="col">${x}</th>`)}</tr></thead>
        <tbody>${join(data, (row, i) => `<tr class="${i === selected ? 'is-traced' : ''}">${join(row, (x) => `<td>${x}</td>`)}</tr>`)}</tbody></table>`;
}

// The nine small plots double as a visual index. Labels below the plots are links.
function symbol(kind) {
    let g = '';
    const bars = (values) => join(values, (v, i) => box(6 + i * 13, 49 - v, 11, v, blue));
    const dots = (i, y, fill) => repeat(5, (j) => dot(11 + 11 * j + i, y + [-1, 2, 0, -2, 0][j], fill, 3.5));
    switch (kind) {
        case 'distribution':
            g = bars([10, 22, 40, 33, 19, 8]);
            break;
        case 'two':
            g = dots(0, 15, blue) + dots(19, 37, rust);
            break;
        case 'three':
            g = join([16, 27, 40], (v, i) => box(9 + i * 25, 49 - v, 16, v, [blue, teal, rust][i]));
            break;
        case 'count':
            g = join([53, 23], (v, i) => box(5, 7 + i * 23, 78, 15, '#c4dbef') + box(5, 7 + i * 23, v, 15, blue));
            break;
        case 'scatter':
            g = join([43, 32, 39, 19, 28, 10, 16, 6], (y, i) => dot(8 + i * 10, y));
            break;
        case 'number':
            g =
                line(6, 46, 84, 6, blue, 3) +
                [0, 1, 2, 3, 4, 5].map((i) => dot(10 + i * 10, [39, 43, 29, 19, 27, 14][i], ink, 3)).join('') +
                line(72, 12, 72, 51, rust, 2, '4 3') +
                dot(72, 12, rust, 5);
            break;
        case 'yesno':
            g =
                '<path d="M4 46 C53 46 28 8 80 8" fill="none" stroke="#1169b2" stroke-width="4"/>' +
                dot(10, 46, ink) +
                dot(74, 8, rust);
            break;
        case 'combine':
            g =
                repeat(3, (i) => line(16, 9 + 18 * i, 63, 27, ink, 2) + box(5, 3 + 18 * i, 14, 12, blue)) +
                dot(68, 27, rust, 10);
            break;
        case 'time':
            g = join(
                [39, 24, 31, 11, 24, 16, 5],
                (y, i, a) =>
                    (i ? line(6 + (i - 1) * 12, a[i - 1], 6 + i * 12, y, teal, 2.5) : '') +
                    dot(6 + i * 12, y, teal, 3)
            );
            break;
        case 'grid':
            g =
                box(5, 4, 76, 45, '#e0eefc') +
                box(5, 4, 76, 12, blue) +
                line(28, 4, 28, 49, 'white', 3) +
                line(54, 4, 54, 49, 'white', 3) +
                line(5, 31, 81, 31, 'white', 3);
            break;
        case 'inspect':
            g =
                dot(35, 23, blue, 20) +
                dot(35, 23, 'white', 16) +
                line(49, 37, 65, 51, blue, 6) +
                line(24, 23, 33, 31, teal, 4) +
                line(31, 31, 46, 15, teal, 4);
            break;
        case 'route':
            g =
                line(22, 27, 42, 27, ink, 2) +
                line(42, 10, 42, 44, ink, 2) +
                line(42, 10, 70, 10, ink, 2) +
                line(42, 44, 70, 44, ink, 2) +
                dot(20, 27, blue, 9) +
                box(59, 3, 15, 15, rust) +
                dot(66, 44, teal, 8);
            break;
    }
    return svg(88, 54, g);
}

function index(t) {
    const routes = [
        ['distribution', 'eda', t('点数の散らばり', 'Score distribution'), t('探索的データ分析', 'Explore data')],
        [
            'two',
            'compare-2',
            t('２組や前後の差', 'Two groups or times'),
            t('t検定・順位の検定', 't and rank tests'),
        ],
        ['three', 'compare-3', t('３組以上の差', 'Three or more groups'), t('分散分析など', 'ANOVA and more')],
        ['count', 'prop', t('割合の違い', 'Compare proportions'), t('クロス集計', 'Cross-tabulation')],
        ['scatter', 'relate', t('２つの数値の関係', 'Two numeric variables'), t('相関分析', 'Correlation')],
        ['number', 'predict', t('得点を予測', 'Predict a score'), t('単回帰・重回帰', 'Linear regression')],
        [
            'yesno',
            'predict',
            t('合格の確率', 'Probability of passing'),
            t('ロジスティック回帰', 'Logistic regression'),
        ],
        [
            'combine',
            'multi',
            t('多くの項目を要約', 'Summarize variables'),
            t('因子分析・主成分分析', 'Factors and PCA'),
        ],
        [
            'time',
            'other',
            t('変化や言葉の傾向', 'Trends and words'),
            t('時系列・テキスト分析', 'Time series and text'),
        ],
    ];
    return `<nav class="picture-map" aria-label="${t('知りたいことから選ぶ', 'Choose by question')}">${join(
        routes,
        ([kind, id, question, method]) =>
            `<a href="#goal-${id}" data-plot="${kind}">${symbol(kind)}<span><b>${question}</b><small>${method}</small></span><span aria-hidden="true">›</span></a>`
    )}</nav>`;
}

function controls(question, labels, draw, initial = 0) {
    return { question, labels, draw, initial };
}

function coin(t) {
    // Binomial frequencies for 10 independent tosses of a fair coin, one-sided.
    const counts = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1];
    return controls(
        t(
            'コインを10回投げた。表が何回出たら珍しい？',
            'How unusual is this many heads in 10 independent fair tosses?'
        ),
        [8, 9, 10].map((v) => t('表が' + v + '回', v + ' heads')),
        (i) => {
            const k = i + 8,
                tail = counts.slice(k).reduce((a, b) => a + b, 0);
            const chart = svg(
                330,
                166,
                box(8 + 28 * k, 24, 28 * (11 - k), 116, '#fff0da') +
                    line(6, 140, 322, 140, ink) +
                    join(
                        counts,
                        (n, x) =>
                            box(12 + 28 * x, 140 - n * 0.43, 20, n * 0.43, x >= k ? rust : blue) +
                            label(22 + 28 * x, 158, x, x >= k ? rust : ink)
                    ) +
                    label(7, 15, t('表の回数ごとの通り数', 'Outcomes per count'), ink, 12, 'start') +
                    label(320, 15, t(k + '回以上', k + ' or more'), rust, 12, 'end') +
                    join(counts, (n, x) => (x >= k ? label(22 + x * 28, 131 - n * 0.43, n, rust, 11) : '')),
                t(
                    '表５回が最多。' + k + '回以上の通り数を合計。',
                    'The peak is five heads. Add outcomes from ' + k + ' up.'
                )
            );
            const total = 2 ** 10,
                probability = tail / total;
            const p = probability.toFixed(3);
            return (
                pair(
                    chart,
                    `<strong>${t('表が' + k + '回以上になるのは', k + ' heads or more')}</strong>
                <b class="picture-result">${tail} / 1,024 ≈ ${(probability * 100).toFixed(1)}%</b>
                <span>p ≈ ${p}</span>　<strong>${t(probability < 0.05 ? '５％水準で有意' : '５％水準で有意とはいえない', probability < 0.05 ? 'Significant at 5%' : 'Not significant at 5%')}</strong>`
                ) +
                note(
                    t(
                        '表と裏は同じ確率で、毎回の結果は独立とする。並び方は 2¹⁰＝1,024 通り。先に「表が多い側」を調べると決めたので、右端の色がついた棒の上の数を足す。',
                        'There are 2¹⁰ = 1,024 equally likely sequences. We chose to test for more heads before tossing. Add the shaded counts on the right.'
                    )
                )
            );
        }
    );
}

function score(t) {
    return controls(
        t('５件法で、逆向きの設問 Q2 に何と答えた？', 'What was the response to reverse-scored item Q2?'),
        ['1', '2', '3', '4', '5'],
        (i) => {
            const v = i + 1,
                reversed = 6 - v;
            const scale = (reverse) =>
                `<div class="score-scale">${repeat(5, (j) => `<span class="${i === j ? 'is-traced' : ''}">${reverse ? 5 - j : j + 1}</span>`)}</div>`;
            return (
                pair(
                    `<b>Q2　${t('元の回答', 'Response')}</b>${scale(false)}
                <b>${t('反転後', 'Reversed')}　6 − ${v} = ${reversed}</b>${scale(true)}`,
                    `<strong>${t('通常の Q1 は４点', 'Q1 stays at 4')}</strong><b class="picture-result">(4 + ${reversed}) ÷ 2 = ${((4 + reversed) / 2).toFixed(1)}</b>${t('２問の平均点', 'Mean of the two scores')}`
                ) +
                note(
                    t(
                        '尺度情報の「反転」は Q2 だけを 1 にする。元の回答は書き換えない。',
                        'Mark only Q2 as reversed (1) in the scale file. Keep the original responses.'
                    )
                )
            );
        }
    );
}

function merge(t) {
    const before = [
            ['A01', 61],
            ['A02', 72],
            ['A03', 83],
        ],
        after = [
            ['A02', 87],
            ['A03', 91],
            ['A01', 70],
        ];
    return controls(
        t('行の順番が違う２枚の表。どの人をたどる？', 'The rows are in a different order. Pick an ID to trace.'),
        before.map((r) => r[0]),
        (i) => {
            const [id, a] = before[i],
                j = after.findIndex((r) => r[0] === id);
            const pre = t('事前', 'Before'),
                post = t('事後', 'After');
            return (
                `<div class="picture-merge">${table(pre, ['ID', t('点数', 'Score')], before, i)}<span aria-hidden="true">＋</span>
            ${table(post, ['ID', t('点数', 'Score')], after, j)}${arrow}${table(
                t('結合後', 'Joined'),
                ['ID', pre, post],
                before.map(([k, v]) => [k, v, after.find((r) => r[0] === k)[1]]),
                i
            )}</div>` +
                note(
                    t(
                        id + ' の行を追うと、' + a + '点 → ' + after[j][1] + '点。同じ人のIDを結合キーにする。',
                        id + ' goes from ' + a + ' to ' + after[j][1] + '. Use the same unique ID in both files.'
                    )
                )
            );
        }
    );
}

function spread(t) {
    return controls(
        t('１人の得点が変わると、平均と中央値は？', 'Change one score. What happens to the mean and median?'),
        [80, 100].map((v) => t('最高点 ' + v, 'Max ' + v)),
        (i) => {
            const scores = [50, 58, 60, 62, i ? 100 : 80],
                mean = scores.reduce((a, b) => a + b) / 5;
            const x = (n) => 18 + (n - 40) * 4.75;
            const plot = svg(
                324,
                130,
                line(18, 89, 303, 89, ink) +
                    repeat(7, (j) => label(x(40 + j * 10), 110, 40 + j * 10)) +
                    line(x(60), 43, x(60), 90, teal, 2, '4 2') +
                    label(x(60) - 5, 32, t('中央値', 'Median'), teal, 13, 'end') +
                    line(x(mean), 43, x(mean), 90, rust, 2) +
                    label(x(mean) + 5, 32, t('平均', 'Mean'), rust, 13, 'start') +
                    join(scores, (n) => dot(x(n), 68, blue, 4)),
                scores.join(', ')
            );
            return (
                pair(
                    plot,
                    `<b>${t('５人の得点', 'Five scores')}</b><div>${scores.join('　')}</div>
                <b class="picture-result">${t('平均', 'Mean')}　${mean}</b><strong>${t('中央値', 'Median')}　60</strong>`
                ) +
                note(
                    t(
                        '最後の１人が20点上がると、平均は４点上がる。真ん中の人は60点のまま。',
                        'Raising the top score by 20 moves the mean by 4. The middle score stays at 60.'
                    )
                )
            );
        }
    );
}

function pairs(t) {
    return controls(
        t('同じ人を２回測った？', 'Did you measure the same people twice?'),
        [t('別々の人', 'Different people'), t('同じ人の前後', 'Same people twice')],
        (i) => {
            const names = i
                ? [t('事前', 'Before'), t('事後', 'After')]
                : [t('Ａ組', 'Class A'), t('Ｂ組', 'Class B')];
            const a = [52, 65, 81],
                b = [67, 61, 89],
                y = (n) => 147 - (n - 40) * 2.25;
            const plot = svg(
                300,
                171,
                join([40, 60, 80], (v) => line(40, y(v), 274, y(v)) + label(22, y(v) + 4, v)) +
                    join(
                        a,
                        (n, k) =>
                            (i ? line(92, y(n), 223, y(b[k]), ink, 2) : '') +
                            dot(92, y(n), blue, 6) +
                            box(217, y(b[k]) - 6, 12, 12, rust)
                    ) +
                    label(92, 165, names[0]) +
                    label(223, 165, names[1]),
                t(
                    i
                        ? '同じ３人の２回の点数を１人ずつ線で結んだ図'
                        : '２組それぞれ３人の点数。対応する人はいない。',
                    i ? 'Each line connects two scores of the same person.' : 'Separate sets of three people.'
                )
            );
            return (
                pair(
                    plot,
                    `<b>${i ? t('対応あり', 'Paired') : t('対応なし', 'Independent')}</b>
                ${
                    i
                        ? table(
                              t('３人分の２列', 'Two columns, three students'),
                              names,
                              a.map((n, j) => [n, b[j]])
                          )
                        : table(
                              t('６人分の２列', 'Two columns, six students'),
                              [t('組', 'Class'), t('得点', 'Score')],
                              [...a.map((v) => ['A', v]), ...b.map((v) => ['B', v])]
                          )
                }`
                ) +
                note(
                    i
                        ? t(
                              '１本の線が１人。事前と事後の差を同じ行で比べる。',
                              'Each line represents one person. Compare before and after within a row.'
                          )
                        : t(
                              '組と点数を１人１行で入力する。別々の人の点は線で結ばない。',
                              'Enter class and score in one row per person. No lines connect different people.'
                          )
                )
            );
        }
    );
}

function proportions(t) {
    const rows = [
        ['A', 8, 10],
        ['B', 10, 40],
    ];
    return controls(
        t('文化祭で「また来たい」と答えたのは？', 'Who would come back to the festival?'),
        [t('人数', 'Counts'), t('割合（行％）', 'Row percentages')],
        (i) => {
            const parts = join(
                rows,
                ([k, n, total], j) => `<div class="prop-row"><b>${k}</b>${meter(i ? n / total : n, i ? 1 : 10, j)}
                <strong>${i ? (100 * n) / total + '%' : t(n + '人', String(n))}</strong></div>`
            );
            return (
                pair(
                    table(
                        t('アンケート', 'Survey'),
                        [t('組', 'Class'), t('はい', 'Yes'), t('回答者', 'Total')],
                        rows
                    ),
                    `<b>${i ? t('各組を100%とする', 'Each class totals 100%') : t('「はい」の人数', 'Yes votes')}</b>${parts}`
                ) +
                note(
                    i
                        ? t(
                              'Ａ組は８÷10＝80%、Ｂ組は10÷40＝25%。割合ではＡ組が高い。',
                              'A is 8/10 = 80%. B is 10/40 = 25%. A has the higher proportion.'
                          )
                        : t(
                              '人数ではＢ組が２人多い。回答者の数が違うので「割合」に切り替えてみよう。',
                              'B has two more yes votes. Switch to percentages to allow for different class sizes.'
                          )
                )
            );
        }
    );
}

function correlation(t) {
    return controls(
        t('点の並びとピアソンの相関係数を見比べよう', 'Compare the points with Pearson’s correlation'),
        [t('右上がり', 'Rising'), t('右下がり', 'Falling'), t('Ｕ字形', 'U shape')],
        (i) => {
            const xs = Array.from({ length: 11 }, (_, j) => j - 5);
            const ys = xs.map((x) => (i === 0 ? x : i === 1 ? -x : x * x));
            // x is centered, so sum(x*y) equals the centered cross product.
            const cross = xs.reduce((v, x, j) => v + x * ys[j], 0),
                avg = ys.reduce((a, b) => a + b) / ys.length;
            const r =
                cross / Math.sqrt(xs.reduce((v, x) => v + x * x, 0) * ys.reduce((v, y) => v + (y - avg) ** 2, 0));
            const plot = svg(
                280,
                158,
                line(21, 12, 21, 131, ink) +
                    line(21, 131, 266, 131, ink) +
                    label(264, 149, 'x') +
                    label(8, 10, 'y') +
                    join([-5, 0, 5], (v) => label(140 + v * 21, 149, v)) +
                    join(i === 2 ? [0, 25] : [-5, 5], (v) =>
                        label(17, 122 - (i === 2 ? v * 4 : (v + 5) * 10), v, ink, 12, 'end')
                    ) +
                    join(ys, (y, j) => dot(35 + j * 21, 118 - (i === 2 ? y * 4 : (y + 5) * 10), blue, 5)),
                ['y = x', 'y = −x', 'y = x²'][i]
            );
            return (
                pair(
                    plot,
                    `<b class="picture-result">r = ${r.toFixed(2).replace('-', '−')}</b>${
                        [
                            t('x が増えると y も増える。', 'As x rises, y rises.'),
                            t('x が増えると y は減る。', 'As x rises, y falls.'),
                            t(
                                '直線的な関係はなくても規則がある。この例では y = x²。',
                                'There is no linear association, but a pattern remains. Here y = x².'
                            ),
                        ][i]
                    }`
                ) +
                note(
                    t(
                        '例の11点を使って計算。点の並びを先に確かめよう。',
                        'Calculated from the 11 example points. Check the shape first.'
                    )
                )
            );
        }
    );
}

function groupPlot(t) {
    return controls(
        t('３組の平均を変えずに、組の中の散らばりを変えると？', 'Keep the same three means. Change the spread.'),
        [t('まとまる', 'Narrow'), t('ばらつく', 'Wide')],
        (i) => {
            const x = (v) => 34 + (v - 20) * 3.45;
            const plot = svg(
                340,
                171,
                join([20, 40, 60, 80, 100], (n) => line(x(n), 12, x(n), 144) + label(x(n), 163, n)) +
                    join([50, 60, 70], (m, j) => {
                        const y = 29 + 46 * j;
                        return (
                            label(14, y + 5, 'ABC'[j]) +
                            line(34, y, 310, y, rule, 1) +
                            join([-2, -1, 0, 1, 2], (k) => dot(x(m + k * (i ? 14 : 3)), y, blue, 4)) +
                            line(x(m), y - 15, x(m), y + 15, rust, 3)
                        );
                    }),
                t(
                    '３組の平均は50点、60点、70点。縦線は各組の平均。',
                    'Class means at 50, 60 and 70. Vertical marks show the means.'
                )
            );
            return (
                pair(
                    plot,
                    `<b>${t('各組５人の平均点', 'Group means (five students each)')}</b>
                <b class="picture-result">50　60　70</b>${t('縦線が平均点。組の中で点数がばらつくほど、組どうしの差は見分けにくい。', 'Each vertical mark shows a group mean. Compare the gaps to the spread within groups.')}`
                ) +
                note(
                    t(
                        'どの組とどの組に差があるかは、事後検定の表で確認する。',
                        'For individual pairs, check the post-hoc table.'
                    )
                )
            );
        }
    );
}

function methods(t) {
    const rows = [
        ['number', t('勉強時間', 'Study time'), t('得点', 'Score'), t('単回帰', 'Simple regression')],
        [
            'combine',
            t('勉強時間 ＋ 前回の点', 'Study time + prior score'),
            t('得点', 'Score'),
            t('重回帰', 'Multiple regression'),
        ],
        [
            'yesno',
            t('勉強時間', 'Study time'),
            t('合格する確率', 'Chance of passing'),
            t('ロジスティック回帰', 'Logistic regression'),
        ],
    ];
    return controls(
        t('予測に使う列と答えの形を選ぶ', 'What goes in and what do you want to predict?'),
        [t('１列で点数', 'One input'), t('２列で点数', 'Two inputs'), t('合否の２択', 'Pass or fail')],
        (i) => {
            const [type, input, output, name] = rows[i];
            return (
                flow([
                    `<small>${t('手がかり', 'Input')}</small><b>${input}</b>`,
                    `${symbol(type)}<b>${name}</b>`,
                    `<small>${t('予測するもの', 'Prediction')}</small><b>${output}</b>`,
                ]) +
                note(
                    i === 2
                        ? t(
                              '元の答えは合格か不合格。予測するのは０〜１の確率。',
                              'Record pass or fail. Predict a probability between 0 and 1.'
                          )
                        : t(
                              '答えの「得点」を目的変数、手がかりを説明変数にする。',
                              'Score is the outcome. The inputs are explanatory variables.'
                          )
                )
            );
        },
        0
    );
}

function textAndTime(t) {
    const weekly = [12, 20, 16, 28, 23, 31];
    return controls(
        t('時間の変化を見る？　言葉の重なりを見る？', 'Time patterns or shared words?'),
        [t('時系列', 'Time series'), t('語の共起', 'Co-occurrence')],
        (i) => {
            if (!i)
                return pair(
                    svg(
                        292,
                        132,
                        line(21, 10, 21, 109, ink) +
                            line(21, 109, 277, 109, ink) +
                            join(weekly, (v, j, a) => {
                                const x = 39 + j * 45,
                                    y = 109 - v * 2.65;
                                return (
                                    (j ? line(x - 45, 109 - a[j - 1] * 2.65, x, y, teal, 3) : '') +
                                    dot(x, y, teal) +
                                    label(x, y - 10, v) +
                                    label(x, 127, j + 1)
                                );
                            }),
                        t('１月から６月の貸出冊数', 'Books borrowed from January to June')
                    ),
                    `<b>${t('図書室の貸出冊数', 'Library loans')}</b><p>${t('左から１月〜６月。日付順に並べると、前の月より減ったのが何月か分かる。', 'January to June, in order. Which months had fewer loans than the previous month?')}</p>`
                );
            return (
                pair(
                    `<div class="joint-words">${repeat(10, (j) => `<span>${j < 7 ? t('数学', 'Math') : '–'}<br>${j > 2 ? t('英語', 'Eng.') : '–'}</span>`)}</div>`,
                    `<b>${t('どちらかを含む10文のうち、両方を含むのは４文。', 'Of 10 sentences with either word, four contain both.')}</b><strong class="picture-result">4 ÷ 10 = 0.4</strong>${t('Jaccard係数', 'Jaccard similarity')}`
                ) +
                note(
                    t(
                        '１枠は１文。共起を調べるときは、同じ文に同じ語が何度出ても１回と数える。',
                        'Each box is one sentence. Repeats within it count only once.'
                    )
                )
            );
        }
    );
}

function structure(t) {
    const e = t('得点', 'Score');
    return controls(
        t('３科目の点数から何を知りたい？', 'What do you want from three subject scores?'),
        [t('共通する要因', 'Shared factor'), t('少ない軸で要約', 'Reduce dimensions')],
        (i) => {
            const plot = svg(
                310,
                153,
                join([0, 1, 2], (j) => {
                    const y = 29 + 48 * j,
                        x = i ? 181 : 101,
                        yy = i ? 76 : y;
                    const end = i
                        ? `${x - 10},${yy - 6} ${x},${yy} ${x - 10},${yy + 6}`
                        : `${x + 10},${yy - 6} ${x},${yy} ${x + 10},${yy + 6}`;
                    return (
                        box(1, y - 19, 92, 38, '#dceefe') +
                        label(47, y + 5, 'ABC'[j] + ' ' + e) +
                        line(101, y, 181, 76, ink, 2) +
                        `<polygon points="${end}" fill="${ink}"/>`
                    );
                }) +
                    box(188, 50, 119, 53, i ? blue : teal) +
                    label(247, 81, i ? t('主成分', 'Component') : t('共通因子', 'Factor'), 'white'),
                t(
                    i ? '点数を組み合わせて主成分を作る' : '共通因子が各科目の点数に影響するというモデル',
                    i
                        ? 'Combine scores to form a component.'
                        : 'A model in which a common factor influences three scores.'
                )
            );
            return pair(
                plot,
                `<b>${i ? t('主成分分析（PCA）', 'Principal component analysis') : t('因子分析', 'Factor analysis')}</b><p>${
                    i
                        ? t(
                              '点数を組み合わせて、データのばらつきをよく表す軸を作る。',
                              'Combine the scores into axes that capture variation.'
                          )
                        : t(
                              '一緒に上下する点数の背後に、共通の要因があると考える。',
                              'Model what the scores share with a factor you cannot directly observe.'
                          )
                }</p>`
            );
        }
    );
}

function workedExamples(t, lang) {
    const title = (kind, id, text) => `${symbol(kind)}${link(id, text)}`;
    const kg = t('体重', 'Weight');
    const figures = {
        'own-data': [
            t('データの準備から分析まで', 'From data to analysis'),
            flow([
                title('grid', 'input-output', t('表を入力', 'Enter data')),
                title('inspect', 'prep-data', t('列名を確認', 'Check columns')),
                title('route', 'choose-analysis', t('分析を選ぶ', 'Choose a method')),
                title('distribution', 'reporting', t('結果を書く', 'Report results')),
            ]) +
                note(
                    t(
                        'Excel・CSV、表の貼り付け、デモのどれでも始められる。分析はブラウザ内で行う。',
                        'Start with Excel, CSV, a pasted table or a demo. Analysis runs in your browser.'
                    )
                ),
            t('初学者モードでの進め方', 'Steps in Beginner mode'),
        ],
        'ai-assist': [
            t('AIの説明と、元の表を照らし合わせる', 'Check the explanation against your table'),
            pair(
                table(
                    t('例　[T1] 相関行列', 'Example [T1] Correlations'),
                    ['', t('面積', 'Area'), t('価格', 'Price')],
                    [
                        [t('面積', 'Area'), '1.000', '<strong>0.918</strong>'],
                        [t('価格', 'Price'), '0.918', '1.000'],
                    ]
                ),
                `<b>${t('表から言える', 'Supported')}</b><div>${t('面積と価格の順位相関は', 'Rank correlation between area and price is ')}<strong>0.918</strong> [T1]</div><b class="ink-rust">${t('表だけでは言えない', 'Not established')}</b><div>${t('増築すれば必ず値上がりする。', 'An extension always raises the price.')}</div>`
            ) +
                note(
                    t(
                        '外部AIに渡す前に、列名・表・自由記述の個人情報を確認。ChatGPTを開くと依頼文がURLや履歴に残る場合がある。',
                        'Check column names, tables and comments for personal data before sharing. Opening ChatGPT can leave the prompt in the URL and history.'
                    )
                ),
            t('送信範囲・個人情報の確認と回答の読み方', 'What gets shared and how to check the answer'),
        ],
        'input-output': [
            t('ファイルがないときは「表を入力」へ', 'No file? Select Paste table'),
            pair(
                `<button class="lab-shot" type="button" aria-haspopup="dialog"><span class="shot-frame"><img src="image/manual/input-${lang}.png" width="1376" height="378" alt="${t('左上のA1に見出しを貼り付ける', 'Paste the header row starting at A1')}"><i data-focus-start style="left:8.6%;top:25.5%;width:19.4%;height:19%"></i></span><span class="shot-caption">${t('画面を拡大', 'Enlarge screenshot')}</span></button>`,
                `<b>${t('見出しを含めてコピー', 'Include the headers')}</b><p>${t('左上のセルに貼り付け、下の「このデータを読み込む」を押す。', 'Paste into the first cell, then press the blue button below the grid.')}</p><strong>${t('この例では２行 × ３列', 'Example result: 2 rows × 3 columns')}</strong>`
            ) +
                `<div class="save-row">${join(
                    [
                        ['camera', t('図 → カメラでPNG', 'Chart → camera for PNG')],
                        ['copy', t('表 → 表タイトル → 表をコピー', 'Table → Table title → Copy table')],
                        ['print', t('全体 → 印刷でPDF', 'Results → Print to PDF')],
                    ],
                    ([icon, title]) => `<span><i aria-hidden="true" class="fas fa-${icon}"></i>${title}</span>`
                )}</div>`,
            t('入力・図の調整・保存の詳しい手順', 'Input, editing and export instructions'),
        ],
        'choose-analysis': [
            t('知りたいことに近い図を選ぶ', 'Pick the picture closest to your question'),
            index(t),
            t('全手法・必要なデータ・見る指標を一覧で確認', 'Compare methods, data types and measures'),
        ],
        reporting: [
            t('数字と、そこから言えることをつなぐ', 'Connect the evidence to your conclusion'),
            pair(
                `<b>${t('住宅105件の順位相関　0.918', '105 homes · rank correlation 0.918')}</b>
                <div class="slope-demo"><img src="image/manual/housing.svg" loading="lazy" width="406" height="242" alt="${t('面積と価格の散布図。82㎡の４件を強調。', 'Area and price. Four homes at 82 m² are marked.')}"></div>
                <small>${t('横軸　面積（㎡）　縦軸　価格（万円）', 'x · Area (m²)　y · Price (¥10,000)')}</small>`,
                `<b>${t('82㎡の最低・最高価格（万円）', 'Prices at 82 m² (¥10,000)')}</b><div class="prop-row">${meter(2452, 3300)}<strong>2,452</strong></div><div class="prop-row">${meter(3180, 3300, true)}<strong>3,180</strong></div>
                <strong>${t('最高と最低の差は728万円', 'Price gap of ¥7.28 million')}</strong>`
            ) +
                note(
                    t(
                        '記述例　広い家ほど価格が高い傾向があった。82㎡の４件でも728万円の差があり、広さだけでは価格は決まらない。',
                        'Example: Larger homes tended to cost more. Prices among the four 82 m² homes differed by ¥7.28 million, so size alone did not determine price.'
                    )
                ),
            t('報告前の確認と検定結果の文例', 'Reporting checklist and example'),
        ],
        'prep-data': [
            t('単位は見出しへ。空欄はそのまま', 'Put units in the header. Leave missing values blank'),
            pair(
                table(
                    t('修正前', 'Before'),
                    ['ID', kg],
                    [
                        ['01', '<strong class="ink-rust">60 kg</strong>'],
                        ['02', ''],
                    ]
                ),
                table(
                    t('修正後', 'After'),
                    ['ID', kg + ' (kg)'],
                    [
                        ['01', '<strong>60</strong>'],
                        ['02', ''],
                    ]
                )
            ) +
                note(
                    t(
                        '１行は１人、１列は１項目。最初の行は列名だけ。セルは結合しない。空欄に０を入れると、０という記録に変わる。',
                        'Use one row per person, one column per variable and one header row. No merged cells. Filling a blank with 0 creates an observed zero.'
                    )
                ),
            t('結合セルや余分な見出しの例', 'Examples with merged cells and extra headers'),
        ],
        'prep-types': [
            t('同じ「１」と「２」でも、平均に意味がある？', 'What do 1 and 2 mean in this column?'),
            pair(
                `<b>${t('数値　練習時間', 'Numeric · practice time')}</b>
                <div class="prop-row">${meter(1, 2)}<b>${t('１時間', '1 hour')}</b></div><div class="prop-row">${meter(2, 2)}<b>${t('２時間', '2 hours')}</b></div>
                <strong>${t('平均は1.5時間', 'Mean = 1.5 hours')}</strong>`,
                `<b>${t('カテゴリ　所属する組', 'Category · class')}</b>
                <div class="category-keys"><span>1　${t('Ａ組', 'Class A')}</span><span>2　${t('Ｂ組', 'Class B')}</span></div>${t('番号は名前の代わり。組ごとに人数を数える。', 'Codes stand for names. Count people in each class.')}`
            ),
            t('数値とカテゴリの例、選べない列の確認', 'Examples and missing choices'),
        ],
        'prep-pvalue': [coin(t), t('p値の意味と判断の注意点', 'Meaning and limits of a p value')],
        'util-support': [
            t('選んだ列から、候補を確かめる', 'Check the suggested method'),
            flow([
                `${symbol('grid')}<b>${t('組 ＋ 得点', 'Class + score')}</b>`,
                `${symbol('two')}<b>${t('別々の２組', 'Two independent classes')}</b>`,
                title('route', 'goal-compare-2', t('２組を比較', 'Compare two groups')),
            ]) +
                note(
                    t(
                        '「分析サポーター」の提案理由が目的と合ったら「この分析を開く」を押す。',
                        'Check the suggestion, then select “Open this analysis”.'
                    )
                ),
            t('候補が複数あるとき', 'When you have several options'),
        ],
        'util-process': [
            t('点数の空欄を除くと、何人残る？', 'Who remains after excluding missing scores?'),
            pair(
                table(
                    t('除外前', 'Before'),
                    ['ID', t('得点', 'Score')],
                    [
                        ['01', '80'],
                        ['02', ''],
                        ['03', '60'],
                    ],
                    1
                ),
                `<b>${t('得点があるのは', 'Scores available')}</b><strong class="picture-result">${t('３人 → ２人', '3 → 2')}</strong>(80 + 60) ÷ 2 = 70`
            ) +
                note(
                    t(
                        '除外する場合の例。どの組から何人抜けたかも確認する。',
                        'One option is to exclude missing scores. Check who was excluded from each group.'
                    )
                ),
            t('欠損処理・フィルタ・逆転処理・標準化', 'Missing values, filters, reversals and scaling'),
        ],
        'util-merge': [
            merge(t),
            t('ファイルの選び方とIDの重複・不一致', 'Select files and check duplicate or missing IDs'),
        ],
        'util-score': [score(t), t('尺度情報ファイルの作り方と空欄の扱い', 'Scoring file and missing responses')],
        'goal-eda': [spread(t), t('ヒストグラムと箱ひげ図の確認', 'Check histograms and box plots')],
        'goal-compare-2': [pairs(t), t('t検定・順位による検定の選び方', 'Choose a t test or rank test')],
        'goal-compare-3': [groupPlot(t), t('一要因・二要因・順位による検定', 'One factor, two factors or ranks')],
        'goal-prop': [
            proportions(t),
            t('カイ二乗・フィッシャー・マクネマーの使い分け', 'Chi-square, Fisher or McNemar'),
        ],
        'goal-relate': [correlation(t), t('ピアソンとスピアマンの違い', 'Pearson or Spearman')],
        'goal-predict': [methods(t), t('回帰の種類と係数の読み方', 'Regression types and coefficients')],
        'goal-multi': [
            structure(t),
            t('因子分析と主成分分析の使い分け', 'Choosing between factor analysis and PCA'),
        ],
        'goal-other': [
            textAndTime(t),
            t('時系列・テキスト分析の手順と読み方', 'Time series and text analysis instructions'),
        ],
    };
    return figures;
}

// The Japanese app already ships these large, annotated examples.
// Keep them optional and load one only when the reader asks for it.
const plates = {
    'util-support': [['analysis_support', '分析を選ぶ']],
    'util-process': [['data_processing', '表を整える']],
    'util-merge': [['data_merge', '２つの表を結合']],
    'util-score': [['factor_score', '得点をまとめる']],
    'goal-eda': [['eda', '分布と箱ひげ図']],
    'goal-compare-2': [
        ['ttest', 't検定'],
        ['mann_whitney', 'U検定'],
        ['wilcoxon_signed_rank', '符号順位検定'],
    ],
    'goal-compare-3': [
        ['anova_one_way', '一要因'],
        ['anova_two_way', '二要因'],
        ['kruskal_wallis', 'クラスカル・ウォリス'],
    ],
    'goal-prop': [
        ['cross_tabulation', 'クロス集計'],
        ['chi_square', 'カイ二乗'],
        ['fisher_exact', 'フィッシャー'],
        ['mcnemar', 'マクネマー'],
    ],
    'goal-relate': [['correlation', '相関係数と散布図']],
    'goal-predict': [
        ['regression_simple', '単回帰'],
        ['regression_multiple', '重回帰'],
        ['logistic_regression', 'ロジスティック回帰'],
    ],
    'goal-multi': [
        ['factor_analysis', '因子分析'],
        ['pca', '主成分分析'],
    ],
    'goal-other': [
        ['time_series', '時系列'],
        ['text_mining', 'テキストマイニング'],
    ],
};

function openPlate(source, file) {
    const dialog = document.createElement('dialog');
    dialog.className = 'plate-view';
    dialog.setAttribute('aria-labelledby', 'plate-heading');
    dialog.innerHTML = `<form method="dialog"><strong id="plate-heading"></strong><button type="button" aria-pressed="false">拡大</button><button autofocus>閉じる</button></form>
        <div class="plate-scroll" tabindex="0"><img alt=""></div>`;
    const heading = source.textContent + 'の図解';
    dialog.querySelector('strong').textContent = heading;
    const image = dialog.querySelector('img');
    image.alt = heading;
    image.src = './image/illustrations/' + file + '.svg';
    const zoom = dialog.querySelector('button');
    zoom.onclick = () => {
        const zoomed = image.classList.toggle('magnified');
        zoom.setAttribute('aria-pressed', String(zoomed));
        zoom.textContent = zoomed ? '全体' : '拡大';
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}

function renderFigure([question, content, caption]) {
    const figure = document.createElement('figure');
    figure.className = 'lesson-picture';
    figure.setAttribute('data-i18n-ignore', '');
    const interactive = typeof question === 'object';
    const heading = interactive ? question.question : question;
    figure.innerHTML = `<figcaption>${heading}</figcaption>`;
    if (!interactive) {
        figure.insertAdjacentHTML('beforeend', content);
        return { figure, summary: caption };
    }
    const { labels, draw, initial } = question;
    const options = document.createElement('div');
    options.className = 'picture-options';
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', heading);
    const result = document.createElement('div');
    result.className = 'picture-output';
    result.setAttribute('role', 'status');
    result.setAttribute('aria-atomic', 'true');
    // All chart markup comes from fixed examples in this module.
    const select = (i) => {
        Array.from(options.children).forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
        result.innerHTML = draw(i);
    };
    labels.forEach((title, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = title;
        button.addEventListener('click', () => select(i));
        options.append(button);
    });
    figure.append(options, result);
    select(initial);
    return { figure, summary: content };
}

export function illustrateGuide(root, lang) {
    const t = (ja, en) => (lang === 'en' ? en : ja);
    const examples = workedExamples(t, lang);
    for (const [id, example] of Object.entries(examples)) {
        const section = root.querySelector('#' + id);
        if (!section || section.querySelector('.lesson-picture')) continue;
        const heading = section.querySelector('h2');
        const { figure, summary } = renderFigure(example);
        const details = document.createElement('details');
        details.className = 'guide-notes';
        const name = document.createElement('summary');
        name.textContent = summary;
        details.append(name);
        // Keep the full original text, tables and links available for review and printing.
        while (heading.nextSibling) details.append(heading.nextSibling);
        section.append(figure, details);
        if (id.startsWith('goal-') || (plates[id] && lang === 'ja')) {
            const nav = document.createElement('div');
            nav.className = 'picture-links';
            if (lang === 'ja' && plates[id]) {
                nav.append('図解例');
                for (const [file, label] of plates[id]) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.textContent = label;
                    b.className = 'figure-link';
                    b.setAttribute('aria-haspopup', 'dialog');
                    b.onclick = () => openPlate(b, file);
                    nav.append(b);
                }
            }
            if (id.startsWith('goal-'))
                nav.insertAdjacentHTML(
                    'beforeend',
                    link('choose-analysis', t('分析の一覧へ戻る', 'Back to the visual index'))
                );
            section.append(nav);
        }
    }
    // The two prediction questions share a section but start with different examples.
    for (const route of root.querySelectorAll('.picture-map a[href="#goal-predict"]')) {
        route.addEventListener('click', () => {
            const buttons = root.querySelectorAll('#goal-predict .picture-options button');
            buttons[route.dataset.plot === 'yesno' ? 2 : 0].click();
        });
    }
    for (const question of root.querySelectorAll('.faq-item')) {
        const answer = question.querySelector('.faq-a');
        const head = question.querySelector('.faq-q');
        if (!answer || !head) continue;
        const item = document.createElement('details');
        item.className = 'guide-notes';
        const summary = document.createElement('summary');
        summary.textContent = head.textContent.trim();
        item.append(summary, answer);
        question.replaceWith(item);
    }
}

// Print the instructions behind the figures, restoring the reader's state afterwards.
let printOnly = [];
window.addEventListener('beforeprint', () => {
    printOnly = Array.from(document.querySelectorAll('.guide-notes:not([open])'));
    printOnly.forEach((el) => (el.open = true));
});
window.addEventListener('afterprint', () => {
    printOnly.forEach((el) => (el.open = false));
    printOnly = [];
});
