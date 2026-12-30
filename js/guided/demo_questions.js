import { getLocale } from '../i18n.js';
import { pick } from './guided_copy.js';

// Fictional attempts. Both the thumbnail and the analysis read these same rows.
const shots = [
    [6,10], [11,13], [9,14], [7,9], [13,12], [10,16], [null,15], [12,15], [8,8],
    [10,14], [9,11], [6,9], [11,17], [15,13], [7,12], [12,null], [9,10], [8,11]
];
const examples = new WeakMap();

export function shotQuestion() {
    return pick('フリースローの成功数はどう変わった？', 'How did free throw scores change?');
}

export function installShotDemo(button, load) {
    const preview = shots.filter(([a,b]) => a != null && b != null).map(([a,b],i) => {
        const x = 6 + i * 10;
        return `<path d="M${x} ${78-a*4}V${78-b*4}" stroke="#87aacd" stroke-width="2"/>
            <circle cx="${x}" cy="${78-a*4}" r="3" fill="white" stroke="#075bb8" stroke-width="1.8"/>
            <circle cx="${x}" cy="${78-b*4}" r="3" fill="#007b73"/>`;
    }).join('');
    const render = () => {
        button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 162 70">${preview}</svg>
            <span><strong>${shotQuestion()}</strong>
            <small>${pick('架空の18人が練習の前後に20本ずつ挑戦', '18 fictional players, 20 shots before and after practice')}</small></span>
            <b>${pick('図と元データを見る', 'Explore the chart and data')} →</b>`;
    };
    render();
    document.addEventListener('easystat:localechange', render);
    button.onclick = () => {
        const labels = getLocale() === 'en' ? ['Before', 'After'] : ['練習前', '練習後'];
        const rows = shots.map(([a,b], i) => ({ ID: i+1, [labels[0]]: a, [labels[1]]: b }));
        examples.set(rows, { labels, title: shotQuestion, shots: true });
        load(pick('フリースロー（20本中）', 'Free throws (out of 20)'), rows);
    };
}

// Only a demo loaded through the picker may suggest columns. Uploads with a
// matching filename are still the user's own data.
export function markDemo(name, rows) {
    const choices = {
        'hs_ttest_demo.csv': { labels: ['読解テスト_事前','読解テスト_事後'],
            title: () => pick('読解テストの前後を比べる', 'Compare the two reading tests') },
        'highschool_life_demo.csv': { labels: ['小テスト_事前','小テスト_事後'],
            title: () => pick('小テストの前後を比べる', 'Compare quiz scores before and after') },
        'demo_all_analysis.csv': { labels: ['数学','英語'], relation: true,
            title: () => pick('数学と英語の関係を調べる', 'Explore maths and English scores') }
    };
    const example = choices[name];
    if (example?.labels.every(label => Object.hasOwn(rows[0],label))) examples.set(rows,example);
}

export function questionFor(rows) {
    return examples.get(rows);
}
