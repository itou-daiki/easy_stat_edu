import { readCoefficient, readCoefficientCell } from './correlation_evidence.js';

export function correlationMethodLabel(english) {
    const spearman = document.querySelector('[name="correlation-method"]:checked')?.value === 'spearman';
    return english ? (spearman ? 'Spearman' : 'Pearson') : (spearman ? 'スピアマン' : 'ピアソン');
}

// Keep the entries only for the lifetime of this particular rendered matrix.
let activeTable;
let activeLocale;

export function updateCorrelationCheck(table, english, output, closePanel) {
    const current = document.getElementById('ai-correlation-check');
    if (current && table && table === activeTable && english === activeLocale) return;
    current?.remove();
    activeTable = table;
    activeLocale = english;
    if (!table?.tHead || !table.tBodies[0] || !output) return;

    const t = (ja, en) => english ? en : ja;
    const method = correlationMethodLabel(english);
    const details = document.createElement('details');
    details.id = 'ai-correlation-check';
    details.setAttribute('data-i18n-ignore', '');
    // Only fixed interface strings go in this template. Insert all column names as text.
    details.innerHTML = `
        <summary>${t('AIが示した相関係数を確かめる', 'Check the AI’s coefficient against the table')}</summary>
        <form autocomplete="off">
            <label class="ai-context-field">${t('1つ目の変数', 'First variable')}<select required></select></label>
            <label class="ai-context-field">${t('2つ目の変数', 'Second variable')}<select required></select></label>
            <label class="ai-context-field">${t('AIが示した相関係数', 'AI coefficient')}
                <input type="text" maxlength="24" required placeholder="${t('符号を含む数値', 'Signed number')}">
            </label>
            <button class="btn-ai-secondary" type="submit">${t('係数を照合', 'Check value')}</button>
            <output role="status"></output>
            <button class="btn-ai-secondary" type="button" hidden>${t('結果表で見る', 'Show cell in table')}</button>
        </form>`;
    const form = details.querySelector('form');
    const [first, second] = form.querySelectorAll('select');
    const field = form.querySelector('input');
    const feedback = form.querySelector('output');
    const show = form.querySelector('[type="button"]');
    const headers = Array.from(table.tHead.rows[0].cells, cell => cell.textContent.trim());
    for (const select of [first, second]) {
        select.add(new Option(t('選んでください', 'Choose a variable'), ''));
        headers.slice(1).forEach((name, i) => select.add(new Option(name, String(i + 1))));
    }

    function clearFeedback() {
        show.hidden = true;
        feedback.textContent = '';
    }
    form.addEventListener('input', clearFeedback);
    form.addEventListener('change', clearFeedback);
    form.addEventListener('submit', event => {
        event.preventDefault();
        clearFeedback();
        if (!table.isConnected) return;
        requestAnimationFrame(() => details.scrollIntoView({ block: 'nearest' }));
        if (first.value === second.value) {
            feedback.textContent = t('異なる2つの変数を選んでください。', 'Select two different variables.');
            return;
        }
        const value = readCoefficient(field.value);
        if (value === null) {
            feedback.textContent = t('−1から1までの数値を入力してください。', 'Enter a number from −1 to 1.');
            return;
        }
        const row = table.tBodies[0].rows[Number(first.value) - 1];
        const cell = row?.cells[Number(second.value)];
        const actual = readCoefficientCell(cell?.firstChild?.textContent);
        if (actual === null) {
            feedback.textContent = t('この組の係数は計算できていません。', 'No coefficient is available for this pair.');
            return;
        }
        const interval = cell.querySelector('span')?.textContent.match(/\[([^,]+),\s*([^\]]+)\]/);
        // The report uses the original full-precision value rounded to two places.
        // Rounding the three-place display a second time can give a different answer.
        const reportTable = document.querySelector('#reporting-table-container-corr table');
        const reportCell = reportTable?.tBodies[0]?.rows[Number(first.value) - 1]?.cells[Number(second.value)];
        const heading = document.createElement('strong');
        heading.textContent = method + ' · ' + headers[first.value] + ' × ' + headers[second.value] + '  ' + actual.toFixed(3);
        const count = cell.querySelector('small')?.textContent;
        if (count) heading.append(` (${count})`);
        let message;
        if (value === actual) {
            message = t('係数が一致しました。この組の件数を確かめ、原因と結果を断定していないか確認しましょう。',
                'The coefficient matches. Check the sample size and watch for unsupported causal claims.');
        } else if (value === readCoefficient(interval?.[1])) {
            message = t('入力値は信頼区間の下限と一致します。上の行の係数を確認しましょう。',
                'That is the lower confidence limit. Check the coefficient on the line above.');
        } else if (value === readCoefficient(interval?.[2])) {
            message = t('入力値は信頼区間の上限と一致します。上の行の係数を確認しましょう。',
                'That is the upper confidence limit. Check the coefficient on the line above.');
        } else if (value === readCoefficientCell(reportCell?.textContent)) {
            message = t('論文報告用の表の係数と一致しました。こちらは小数第3位までの表示です。結論も確かめましょう。',
                'The two-decimal report table matches. This matrix shows three places. Check the conclusion too.');
        } else {
            message = t('表示値と一致しません。変数の組、符号、丸め方を確認しましょう。',
                'The displayed value differs. Check the pair, sign and rounding.');
        }
        feedback.append(heading, message);
        show.hidden = false;
    });
    show.addEventListener('click', () => {
        const cell = table.tBodies[0].rows[Number(first.value) - 1]?.cells[Number(second.value)];
        if (!cell?.isConnected) return;
        closePanel();
        requestAnimationFrame(() => {
            cell.tabIndex = -1;
            cell.focus({ preventScroll: true });
            cell.scrollIntoView({ block: 'center', inline: 'center' });
        });
    });
    output.before(details);
}
