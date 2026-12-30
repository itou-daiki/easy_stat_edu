// A first reading of a single comparison, built from the test's actual cases.
// The original report tables, chart editors and AI inputs remain authoritative.
import { escapeHtml as esc, pick } from '../guided/guided_copy.js';
import { questionFor } from '../guided/demo_questions.js';
import { sourceNumber } from '../utils/contingency_rows.js';
import { toNumericCell } from '../utils.js';
import { signed } from './paired_evidence.js';

const fmt = n => Number(n.toPrecision(5)).toString();

function scale(values, fixed) {
    if (fixed) return { lo: 0, hi: 20, ticks: [0,5,10,15,20] };
    const min = Math.min(...values), max = Math.max(...values);
    const step = (max - min || 1) / 5;
    const power = 10 ** Math.floor(Math.log10(step));
    const unit = [1,2,2.5,5,10].find(k => k * power >= step) * power;
    const lo = Math.floor(min / unit) * unit, hi = Math.ceil(max / unit) * unit;
    return { lo, hi, ticks: Array.from({length: Math.round((hi-lo)/unit)+1}, (_,i) => lo+i*unit) };
}

function drawChart(el, model) {
    const { points, paired, shots } = model;
    const width = Math.round(el.clientWidth);
    if (!width) return;
    const narrow = width < 490;
    const h = narrow ? 184 : 308;
    const y = scale(points.flatMap(r => paired ? [r.a,r.b] : [r.b]), shots);
    const x = paired ? null : scale(points.map(r => r.a));
    const left = Math.max(30, ...y.ticks.map(t => fmt(t).length * 9 + 12));
    const right = width - (paired ? 10 : 28);
    const bottom = h - 30;
    const px = (v, i) => left + (right-left) * (paired ? (i+.5)/points.length : (v-x.lo)/(x.hi-x.lo));
    const py = v => bottom - (bottom-14)*(v-y.lo)/(y.hi-y.lo);
    const line = (x1,y1,x2,y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" class="grid-rule"/>`;
    const text = (x,y,label,anchor='middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${label}</text>`;
    const grid = y.ticks.map(t => line(left,py(t),right,py(t))+text(left-9,py(t)+4,fmt(t),'end'));
    if (!paired) x.ticks.forEach(t => grid.push(line(px(t),14,px(t),bottom)+text(px(t),h-7,fmt(t))));
    const step = (right-left)/points.length;
    const lastRow = points.at(-1).line ?? points.length;
    const labelEvery = Math.ceil((String(lastRow).length * 7 + 4) / step);
    const r = Math.min(narrow ? 5 : 7, step*.32);
    const marks = points.map(({a,b,line},i) => {
        const cx = px(a,i), cy = py(b);
        if (!paired) return `<circle data-point="${i}" cx="${cx}" cy="${cy}" r="${points.length>150 ? 3 : narrow ? 5 : 6}" class="obs"/>`;
        const row = line ?? i+1;
        const label = i % labelEvery === 0 ? text(cx,h-7,row) : '';
        return `<g data-point="${i}">
            <rect x="${cx-step/2}" y="0" width="${step}" height="${h}" fill="transparent"/>
            <path d="M${cx} ${py(a)}V${cy}" stroke-width="${r*.8}" class="join"/>
            <circle cx="${cx}" cy="${py(a)}" r="${r}" class="a"/>
            <circle cx="${cx}" cy="${cy}" r="${a===b ? r*.55 : r}" class="b"/>${label}</g>`;
    });
    el.innerHTML = `<svg role="img" width="${width}" height="${h}" aria-label="${esc(model.chartLabel)}">
        ${grid.join('')}${marks.join('')}</svg>`;
}

function sourceDialog(model) {
    const dialog = document.createElement('dialog');
    dialog.className = 'reading-rows';
    dialog.dataset.i18nIgnore = '';
    dialog.setAttribute('aria-labelledby','reading-rows-title');
    dialog.innerHTML = `<form method="dialog"><h3 id="reading-rows-title">${pick('元の行と集計対象','Source rows')}</h3>
        <button autofocus>${pick('図に戻る','Back to chart')}</button></form>
        <table><thead><tr><th>${pick('行','Row')}</th>${model.names.map(n=>`<th>${esc(n)}</th>`).join('')}<th>${pick('扱い','Status')}</th></tr></thead>
        <tbody>${model.rows.map(({line,a,b})=>`<tr><th>${line}</th><td>${Number.isFinite(a)?a:'—'}</td><td>${Number.isFinite(b)?b:'—'}</td>
        <td>${!Number.isFinite(a)||!Number.isFinite(b)?pick('欠測・除外','Missing, excluded'):pick('使用','Used')}</td></tr>`).join('')}</tbody></table>`;
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
}

function render(host, model) {
    const { paired, names, points, result, shots, omitted } = model;
    const demoLabels = pick(['練習前','練習後'], ['Before','After']);
    const [first,second] = shots ? names.map(n => demoLabels[model.example.labels.indexOf(n)]) : names.map(esc);
    const keyed = paired && names.some(name => name.length > 9);
    const n = points.length;
    const basis = paired ? pick('対応のあるt検定','Paired t-test') : model.rank ?
        pick('スピアマンの順位相関','Spearman correlation') : pick('ピアソンの相関','Pearson correlation');
    const title = shots ? pick('フリースローの成功数','Free throws made') : paired ?
        pick('対応する2つの値を比べる','Two measurements per pair') : pick('2つの数値の関係','Relationship between two measures');
    const count = paired ? pick(`${n}組`,`${n} pairs`) : pick(`${n}件`,`${n} points`);
    const used = pick(`${count}を使用`,`${count} included`);
    const excluded = pick(`${omitted}件を除外`,`${omitted} excluded`);
    const xLabel = paired ? (points[0].line ? pick('元の表の行番号','Source row') : pick('照合した組の順','Matched pair')) : `X　${first}`;
    const left = paired ? `<span class="legend-a">${keyed ? 'A　' : ''}${first}</span><span class="legend-b">${keyed ? 'B　' : ''}${second}</span>` : `Y　${second}`;
    const stat = paired ? signed(result.diffMean) : result.r.toFixed(3);
    const scale = shots ? pick('20本中','out of 20') : '';
    const up = paired && points.filter(r=>r.b>r.a).length;
    const down = paired && points.filter(r=>r.b<r.a).length;
    const numbers = paired ? `<div class="reading-means">
        <div><dt class="legend-a">${keyed ? 'A' : first}</dt><dd>${result.mean1.toFixed(2)}</dd></div>
        <div><dt class="legend-b">${keyed ? 'B' : second}</dt><dd>${result.mean2.toFixed(2)}</dd></div></div>` : '';
    const delta = keyed ? 'A − B' : shots ? (names[0] === model.example.labels[0] ? pick('練習前 − 練習後','Before − After') : pick('練習後 − 練習前','After − Before')) : pick('1列目 − 2列目','First − second');
    const p = result.p_value < .001 ? 'p &lt; .001' : `p = ${result.p_value.toFixed(3)}`;
    const improved = shots && (names[0] === model.example.labels[0] ? up : down);
    const note = shots
        ? pick(`練習後は平均で${Math.abs(result.diffMean).toFixed(2)}本多く、${n}人中${improved}人で成功数が増えました。`,
            `Players made ${Math.abs(result.diffMean).toFixed(2)} more shots on average after practice. ${improved} of ${n} improved.`)
        : paired
        ? pick(`2つ目の値が大きいのは${up}組、同じは${n-up-down}組、小さいのは${down}組です。`,
            `The second value is higher in ${up} pairs, unchanged in ${n-up-down} and lower in ${down}.`)
        : pick('点の並びと外れた点を確かめます。相関だけでは因果関係はわかりません。',
            'Check the pattern and outliers. Correlation alone cannot establish cause and effect.');
    const chartLabel = `${title} · ${names.join(' / ')} · ${used} · ${excluded}`;
    host.dataset.resultLabel = `${basis} · ${used} · ${excluded}`;
    host.innerHTML = `<header><div><p>${basis}</p><h2>${title} ${scale ? `<small>${scale}</small>` : ''}</h2></div>
        <button type="button" data-source><strong>${used}</strong><span>${excluded}</span>
            <b>${pick('元の行を見る','Source rows')} ↗</b></button></header>
        <div class="reading-layout">
            <figure><div class="reading-legend">${left}</div>
                <div class="reading-plot"></div><figcaption>${xLabel}</figcaption>
            </figure>
            <section class="reading-stats"><h3>${paired ? pick('平均の比較','Means') : pick('相関係数','Correlation')}</h3>
                <dl>${numbers}
                    <div class="reading-stat"><dt>${paired ? pick('平均差','Mean difference') : model.rank ? 'ρ' : 'r'}
                        ${paired ? `<small>${delta}</small>` : ''}</dt><dd>${stat}</dd></div>
                </dl>
                <p class="reading-interval">${paired ? `95% CI [${result.ci_95_low.toFixed(2)}, ${result.ci_95_high.toFixed(2)}]　` : ''}${p}</p>
                <p class="reading-note">${note}</p>
            </section>
        </div>
        <footer><button class="dit-action" data-report>${pick('結果表と解釈を見る','Tables and interpretation')} ↓</button>
            <button data-edit>${pick('列を選び直す','Change columns')}</button></footer>`;
    const chart = host.querySelector('.reading-plot');
    host.draw = () => drawChart(chart, {...model,chartLabel});
    host.draw();
}

// One observer for the active figure. Avoid retaining a previous table after
// changing the selection, switching methods or leaving the analysis screen.
let active;

export function readingLabel() {
    return active?.host.isConnected ? active.host.dataset.resultLabel : '';
}

export function clearReading() {
    if (!active) return;
    active.resize.disconnect();
    active.host.remove();
    active.back.remove();
    active = null;
}

function go(element) {
    if (!element) return;
    if (!element.matches('summary,button,select,input')) element.tabIndex = -1;
    element.focus({preventScroll:true});
    element.scrollIntoView({block:'start',behavior:'instant'});
}

function show(model, results) {
    clearReading();
    const host = document.createElement('section');
    host.className = 'reading';
    host.tabIndex = -1;
    host.dataset.localOnly = '';
    host.dataset.i18nIgnore = '';
    const root = document.getElementById('analysis-content');
    const back = document.createElement('button');
    back.type = 'button';
    back.dataset.returnChart = '';
    back.dataset.localOnly = '';
    back.dataset.i18nIgnore = '';
    const refresh = () => {
        render(host, model);
        back.textContent = pick('↑ 図に戻る','↑ Back to chart');
    };
    back.onclick = () => go(host);
    const decision = root.querySelector('.guided-decision');
    if (decision) {
        root.prepend(host);
        results.prepend(back);
    } else {
        results.prepend(host);
        host.after(back);
    }
    refresh();
    host.onclick = event => {
        if (event.target.closest('[data-edit]')) {
            if (root.querySelector('.guided-decision')) {
                window.backToHome();
                const field = document.querySelector('#guided-panel .guided-fields input:checked');
                field?.focus({preventScroll:true});
                field?.scrollIntoView({block:'center',behavior:'instant'});
            }
            else go(root.querySelector(model.paired ? '#paired-var-pre' : '#correlation-vars-container .multiselect-trigger'));
        }
        if (event.target.closest('[data-report]')) go(back);
        if (event.target.closest('[data-source]')) {
            const trace = results.querySelector('.pair-trace');
            if (!trace) return sourceDialog(model);
            trace.open = true;
            go(back);
        }
    };
    // Changing the SVG height inside the observer re-triggers the same
    // figure's resize on WebKit. Plot once per change of available width.
    let lastWidth = host.querySelector('figure').clientWidth;
    const resize = new ResizeObserver(([entry]) => {
        const width = Math.round(entry.contentRect.width);
        if (!width || width === lastWidth) return;
        lastWidth = width;
        requestAnimationFrame(() => {
            if (host.isConnected && lastWidth === width) host.draw();
        });
    });
    resize.observe(host.querySelector('figure'));
    active = {host, back, refresh, resize};
}

globalThis.document?.addEventListener('easystat:localechange', () => {
    if (!active?.host.isConnected) return;
    active.resize.disconnect();
    active.refresh();
    active.resize.observe(active.host.querySelector('figure'));
});

export function readPairs(data, audit, result) {
    if (audit.used.length > 80) return; // preserve legibility, use the existing detailed charts
    const example = questionFor(data);
    show({ names:[audit.before,audit.after], example, shots:example?.shots && example.labels.includes(audit.before) && example.labels.includes(audit.after), paired:true, result,
        points:audit.used, omitted:audit.records.length-audit.used.length },document.getElementById('results-section'));
}

export function readCorrelation(data, names, rank, r, p_value) {
    clearReading();
    if (names.length !== 2 || data.length > 1500) return;
    const rows = data.map((row,i) => ({line:sourceNumber(row,i), a:toNumericCell(row[names[0]]), b:toNumericCell(row[names[1]])}));
    const points = rows.filter(row=>Number.isFinite(row.a) && Number.isFinite(row.b));
    show({names, rank, result:{r,p_value}, points, rows, omitted:rows.length-points.length},
        document.getElementById('analysis-results'));
}
