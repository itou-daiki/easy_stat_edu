import { getLocale } from './i18n.js';
import { copyTextToClipboard } from './chatgpt_handoff.js';

const t = (ja, en) => getLocale() === 'en' ? en : ja;
const decisions = () => [
    ['use', t('採用', 'Accept')], ['change', t('修正', 'Revise')], ['wait', t('保留', 'Defer')]
];
const routes = () => [
    ['analyze', t('再分析', 'Analyze again'), t('次に確かめること', 'What to check next'),
        t('使う列や、比べたいことを書きます。', 'Name the columns and what you will compare.')],
    ['collect', t('追加調査', 'Collect data'), t('追加調査の計画', 'Data collection plan'),
        t('足りない情報を、誰から、いつ、どう集めますか。', 'What is missing? From whom, when and how will you collect it?')],
    ['finish', t('終了', 'Conclude'), t('問いへの答えと終了する理由', 'Conclusion and reason to stop'),
        t('分かったことと、今のデータでは言えないことをまとめます。', 'What can you conclude? What is still uncertain?')]
];

function choices(name, options) {
    return `<div class="inquiry-choices">${options.map(([value, label]) =>
        `<label><input type="radio" name="${name}" value="${value}" required>${label}</label>`
    ).join('')}</div>`;
}

// Use a read-only view of the displayed results. Never insert dataset text into HTML.
function tablePicker(form, tables) {
    const toggle = form.querySelector('[data-pick]');
    const container = form.querySelector('.inquiry-tables');
    toggle.hidden = !tables.length;
    toggle.onclick = () => {
        container.hidden = !container.hidden;
        toggle.setAttribute('aria-expanded', String(!container.hidden));
        if (container.hidden || container.childElementCount) return;
        const select = document.createElement('select');
        select.setAttribute('aria-label', t('結果表', 'Result table'));
        const grid = document.createElement('div');
        grid.className = 'inquiry-grid';
        tables.forEach(({ caption }, i) => select.add(new Option(`T${i + 1}　${caption}`, String(i))));
        container.append(select, grid);
        select.onchange = () => {
            const { headers, rows } = tables[select.selectedIndex];
            const table = document.createElement('table');
            const head = table.createTHead().insertRow();
            headers.forEach(text => {
                const th = document.createElement('th');
                th.textContent = text;
                head.append(th);
            });
            const body = table.createTBody();
            rows.forEach((row, i) => {
                const tr = body.insertRow();
                row.forEach((value, j) => {
                    const td = tr.insertCell();
                    if (!value) return;
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = value;
                    const reference = [
                        select.selectedOptions[0].text, t(`${i + 1}行${j + 1}列`, `Row ${i + 1}, column ${j + 1}`),
                        j ? row[0] : '', headers[j], value
                    ].filter(Boolean).join(' / ');
                    button.setAttribute('aria-label', reference);
                    button.onclick = () => {
                        const field = form.elements.namedItem('evidence');
                        field.value = reference;
                        field.dispatchEvent(new Event('input', { bubbles: true }));
                        toggle.click();
                        field.focus();
                    };
                    td.append(button);
                });
            });
            grid.replaceChildren(table);
        };
        select.onchange();
    };
}

export function createNotebook({ readResult, methods, openMethod }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'inquiry-dialog';
    dialog.dataset.i18nIgnore = '';
    dialog.setAttribute('aria-labelledby', 'inquiry-title');
    document.body.append(dialog);
    let draft;
    let result;
    let step;
    let activePlan;
    const reminder = document.createElement('section');
    reminder.className = 'inquiry-reminder';
    reminder.dataset.i18nIgnore = '';
    const records = [];
    const historyButton = document.createElement('button');
    historyButton.type = 'button';
    historyButton.className = 'lesson-switch';
    historyButton.dataset.i18nIgnore = '';
    historyButton.hidden = true;
    historyButton.onclick = () => {
        showHistory();
        dialog.showModal();
    };
    document.querySelector('.app-utilities').prepend(historyButton);

    // Keep the student's plan visible without adding it to the result or the AI input.
    function setPlan(plan) {
        activePlan = plan;
        reminder.remove();
        reminder.replaceChildren();
        if (!plan) return;
        const label = t('今回確かめること', 'What to check now');
        reminder.setAttribute('aria-label', label);
        const title = document.createElement('strong');
        title.textContent = label;
        const question = document.createElement('span');
        question.textContent = plan.question;
        reminder.append(title, question, document.createTextNode(plan.action));
        document.getElementById('analysis-content').before(reminder);
    }

    function showHistory() {
        dialog.innerHTML = `<form>
            <header><h2 id="inquiry-title">${t('探究ノート', 'Inquiry notebook')}</h2>
                <button type="button" class="inquiry-close" aria-label="${t('閉じる', 'Close')}">×</button></header>
            <h3>${t('これまでの記録', 'Decision history')}</h3>
            <p class="inquiry-hint">${t('このページ内だけの記録です。必要な場合はデータの読み替えや再読み込みの前に保存してください。',
                'Save any records you need before reloading or changing data.')}</p>
            <div class="inquiry-records"></div>
            <output role="status"></output>
            <footer>
                <button type="button" data-copy>${t('記録をコピー', 'Copy notes')}</button>
                <button type="button" class="inquiry-primary" data-file>${t('テキストを保存', 'Save text file')}</button>
            </footer>
        </form>`;
        const notes = records.join('\n\n');
        dialog.querySelector('.inquiry-close').onclick = () => dialog.close();
        const container = dialog.querySelector('.inquiry-records');
        for (const note of records.slice().reverse()) {
            const entry = document.createElement('p');
            entry.textContent = note;
            container.append(entry);
        }
        const status = dialog.querySelector('output');
        dialog.querySelector('[data-copy]').onclick = async () => {
            try {
                await copyTextToClipboard(notes);
                status.textContent = t('記録をコピーしました。', 'Notes copied.');
            } catch {
                status.textContent = t('コピーできません。テキストを保存してください。', 'Could not copy. Save the text file instead.');
            }
        };
        dialog.querySelector('[data-file]').onclick = () => {
            const file = new Blob(['\uFEFF', notes], { type: 'text/plain;charset=utf-8' });
            const anchor = document.createElement('a');
            anchor.href = URL.createObjectURL(file);
            anchor.download = 'easyStat-inquiry.txt';
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(anchor.href), 10000);
        };
        dialog.scrollTop = 0;
        if (dialog.open) dialog.querySelector('.inquiry-close').focus();
    }

    function reset() {
        setPlan();
        dialog.close();
        dialog.replaceChildren();
        draft = result = null;
        records.length = 0;
        historyButton.hidden = true;
    }

    function savePlan(form) {
        const route = routes().find(item => item[0] === draft.route);
        const method = draft.route === 'analyze' ? form.elements.namedItem('method').selectedOptions[0] : null;
        const decision = decisions().find(item => item[0] === draft.decision)[1];
        const entry = [
            `#${records.length + 1}　${draft.title}`,
            [t('探究の問い', 'Question'), draft.question],
            [t('最初の見通し', 'Initial view'), draft.initial],
            [t('AIの助言', 'AI advice'), draft.advice],
            [t('根拠', 'Evidence'), draft.evidence],
            [t('判断', 'Decision'), decision],
            [t('理由', 'Reason'), draft.reason],
            [t('次の方針', 'Next step'), route[1], method?.text],
            [route[2], draft.plan]
        ].map(row => Array.isArray(row) ? row.filter(Boolean).join('　') : row).join('\n');
        records.push(entry);
        historyButton.hidden = false;
        historyButton.textContent = t('探究の記録', 'Saved notes') + ` (${records.length})`;
        const nextPlan = { question: draft.question, action: draft.plan, purpose: result.purpose };
        draft = result = null;
        if (method) {
            dialog.close();
            openMethod(method.value, nextPlan);
        } else {
            setPlan();
            showHistory();
        }
    }

    function open() {
        const next = readResult();
        const changed = draft && next && draft.id !== next.id;
        if (changed && !window.confirm(t('結果か問いが変わりました。書きかけの内容を消して、新しく始めますか？',
            'The question or results changed. Discard the unfinished entry and start again?'))) return;
        result = next;
        if (next && (!draft || changed)) {
            const question = activePlan && activePlan.purpose === next.purpose ? activePlan.question : next.purpose;
            draft = { id: next.id, question, title: next.title, plans: {} };
            step = 'before';
        }
        render();
        dialog.showModal();
    }

    function render() {
        dialog.innerHTML = `
            <form autocomplete="off">
                <header><h2 id="inquiry-title">${t('探究ノート', 'Inquiry notebook')}</h2>
                    <button type="button" class="inquiry-close" aria-label="${t('閉じる', 'Close')}">×</button>
                </header>
                <div class="inquiry-body"></div>
                <output role="status"></output>
                <footer></footer>
                <p class="inquiry-hint">${t('このページ内だけに残ります。再読み込みやデータの読み替えで消えます。個人情報は書かないでください。',
                    'Kept on this page only. Reloading or replacing the data clears it. Omit personal information.')}</p>
            </form>`;
        const form = dialog.querySelector('form');
        const body = form.querySelector('.inquiry-body');
        const footer = form.querySelector('footer');
        form.querySelector('.inquiry-close').onclick = () => dialog.close();
        if (records.length) {
            const history = document.createElement('button');
            history.type = 'button';
            history.textContent = t('記録を見る', 'View notes') + ` (${records.length})`;
            history.onclick = showHistory;
            form.querySelector('header').insertBefore(history, form.querySelector('.inquiry-close'));
        }
        if (!result) {
            body.textContent = t('分析を実行して、結果が表示されてから開いてください。', 'Run an analysis and open this notebook when the results appear.');
            return;
        }

        const title = document.createElement('p');
        title.className = 'inquiry-source';
        title.textContent = draft.title;
        body.before(title);
        const summary = document.createElement('div');
        summary.className = 'inquiry-summary';
        body.before(summary);
        function line(label, value) {
            const p = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = label;
            p.append(strong, document.createTextNode(value));
            summary.append(p);
        }
        if (step !== 'before') {
            line(t('問い', 'Question'), draft.question);
            line(t('見通し', 'Initial view'), draft.initial);
        }
        if (step === 'before') {
            body.innerHTML = `<h3>${t('助言を読む前に', 'Before reading the advice')}</h3>
                <label>${t('探究の問い', 'Inquiry question')}
                    <textarea name="question" rows="2" required maxlength="600"></textarea></label>
                <label>${t('助言を読む前の見通し', 'Your initial view')}
                    <textarea name="initial" rows="3" required maxlength="800" placeholder="${t('表やグラフを見て、どんなことが言えそうですか。', 'What do the results suggest?')}"></textarea></label>
                <p class="inquiry-hint">${t('授業で書いた初案があれば、そのまま写します。初案を残す前に助言を読んだ場合は「初案なし」と書いてください。次に進むと見通しは変更できません。', 'Copy any initial notes you made in class. If you read the advice first and have no notes, enter “No initial view”. This field is locked after this step.')}</p>`;
            footer.innerHTML = `<button class="inquiry-primary">${t('見通しを残す', 'Keep initial view')}</button>`;
        } else if (step === 'judge') {
            body.innerHTML = `<h3>${t('⑥ 助言をどう扱うか', '⑥ Decide how to use the advice')}</h3>
                <p class="inquiry-hint">${t('一度閉じて、先生から配られた助言やAIの回答を読んでから戻れます。', 'Close this window to read the shared advice or AI response, then return.')}</p>
                <label>${t('AIの助言の要点', 'Main point of the advice')}
                    <textarea name="advice" rows="2" maxlength="1200" required></textarea></label>
                <button type="button" data-pick aria-expanded="false">${t('結果表から選ぶ', 'Select from results')}</button>
                <div class="inquiry-tables" hidden></div>
                <label>${t('根拠にした箇所', 'Evidence in the results')}
                    <textarea name="evidence" rows="2" maxlength="2400" required placeholder="${t('表のセルを選ぶか、図や数値を記入してください。', 'Select a cell or describe the figure or value.')}"></textarea></label>
                <fieldset><legend>${t('私の判断', 'My decision')}</legend>${choices('decision', decisions())}</fieldset>
                <label>${t('判断の理由', 'Reason for your decision')}
                    <textarea name="reason" rows="2" maxlength="800" required placeholder="${t('結果と比べて、どこを使いますか。変更するならどう直しますか。', 'What fits the results? How would you change the advice?')}"></textarea></label>`;
            tablePicker(form, result.tables);
            footer.innerHTML = `<button class="inquiry-primary">${t('次の方針へ', 'Plan next step')}</button>`;
        } else {
            line(t('根拠', 'Evidence'), draft.evidence);
            line(decisions().find(([key]) => key === draft.decision)[1], draft.reason);
            body.innerHTML = `<h3>${t('⑦ 次の方針', '⑦ Next step')}</h3>
                <fieldset><legend>${t('ここからどうしますか', 'How will you proceed?')}</legend>
                    ${choices('route', routes())}</fieldset>
                <label hidden>${t('次に使う機能', 'Next tool')}
                    <select name="method" required disabled>
                        <option value="">${t('選んでください', 'Choose a tool')}</option>
                    </select></label>
                <label hidden><span></span><textarea name="plan" rows="3" required maxlength="1000" disabled></textarea></label>`;
            footer.innerHTML = `<button type="button">${t('判断に戻る', 'Back to decision')}</button>
                <button class="inquiry-primary" type="submit">${t('記録する', 'Save entry')}</button>`;
            footer.firstElementChild.onclick = () => { step = 'judge'; render(); };
            const method = form.elements.namedItem('method');
            for (const item of methods()) method.add(new Option(item.title, item.key));
            method.value = draft.method || '';
            const plan = form.elements.namedItem('plan');
            function updateRoute() {
                const route = routes().find(item => item[0] === draft.route);
                const analyze = draft.route === 'analyze';
                method.parentNode.hidden = method.disabled = !analyze;
                plan.parentNode.hidden = plan.disabled = !route;
                plan.previousElementSibling.textContent = route?.[2] || '';
                plan.placeholder = route?.[3] || '';
                footer.lastElementChild.textContent = analyze ? t('記録して分析へ', 'Save and open analysis') : t('記録する', 'Save entry');
            }
            form.querySelector('fieldset').onchange = () => {
                const route = form.elements.namedItem('route').value;
                if (route !== draft.route) {
                    if (draft.route) draft.plans[draft.route] = plan.value;
                    draft.route = route;
                    draft.plan = plan.value = draft.plans[route] || '';
                    plan.setCustomValidity('');
                }
                updateRoute();
            };
            updateRoute();
        }
        for (const field of form.querySelectorAll('textarea, input[type=radio]')) {
            if (field.type === 'radio') field.checked = field.value === draft[field.name];
            else field.value = draft[field.name] || '';
        }
        form.oninput = ({ target }) => {
            if (!target.name || target.name === 'route') return;
            target.setCustomValidity('');
            draft[target.name] = target.value;
        };
        form.onsubmit = event => {
            event.preventDefault();
            if (readResult()?.id !== draft.id) {
                form.querySelector('output').textContent = t('結果が変わりました。閉じて新しい結果を確認してください。', 'Results changed. Close and check the current results.');
                return;
            }
            for (const field of form.querySelectorAll('textarea[required]:enabled')) {
                if (!field.value.trim()) {
                    field.setCustomValidity(t('空白以外の内容を入力してください。', 'Enter more than spaces.'));
                    field.reportValidity();
                    return;
                }
            }
            Object.assign(draft, Object.fromEntries(new FormData(form)));
            if (step === 'plan') {
                savePlan(form);
                return;
            }
            step = step === 'before' ? 'judge' : 'plan';
            render();
        };
        dialog.scrollTop = 0;
        const heading = form.querySelector('h3');
        heading.tabIndex = -1;
        if (dialog.open) heading.focus({ preventScroll: true });
    }

    return { open, reset, setPlan, hasNotes: () => Boolean(draft || records.length) };
}
