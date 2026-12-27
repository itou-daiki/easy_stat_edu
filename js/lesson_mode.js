import { getLocale } from './i18n.js';
import { copyTextToClipboard } from './chatgpt_handoff.js';
import { createNotebook } from './inquiry_notebook.js?v=20261216-inquiry';

export function installLessonMode(analysis) {
    const t = (ja, en) => getLocale() === 'en' ? en : ja;
    const settings = document.createElement('button');
    settings.type = 'button';
    settings.className = 'lesson-switch';
    settings.dataset.i18nIgnore = '';
    settings.setAttribute('aria-haspopup', 'dialog');
    document.querySelector('.app-utilities').prepend(settings);

    const dialog = document.createElement('dialog');
    dialog.className = 'inquiry-dialog lesson-settings';
    dialog.dataset.i18nIgnore = '';
    dialog.setAttribute('aria-labelledby', 'lesson-title');
    document.body.append(dialog);

    const book = document.createElement('button');
    book.type = 'button';
    book.className = 'inquiry-launch';
    book.setAttribute('aria-haspopup', 'dialog');
    book.dataset.i18nIgnore = '';
    document.getElementById('analysis-header').append(book);
    const panelLink = document.createElement('button');
    panelLink.type = 'button';
    panelLink.className = 'btn-ai-secondary inquiry-panel-link';
    panelLink.dataset.i18nIgnore = '';
    document.getElementById('ai-beginner-guide').before(panelLink);
    const notebook = createNotebook(analysis);
    book.onclick = panelLink.onclick = () => notebook.open();
    let ready = false;
    function setReady(value) {
        ready = value;
        panelLink.hidden = book.hidden || !ready;
    }
    let preview = 'standard';

    function refresh() {
        // Links select the display, never a student identity. No device-wide preference.
        const lesson = new URLSearchParams(location.hash.slice(1)).get('lesson');
        const pinned = lesson === 'standard' || lesson === 'decision';
        const supported = (pinned ? lesson : preview) === 'decision';
        settings.hidden = pinned;
        settings.innerHTML = `<i class="fas fa-sliders" aria-hidden="true"></i> ${t('授業設定', 'Lesson settings')} <small>${t('教員用', 'Teachers')}</small>${supported ? t(' · 判断支援', ' · Decision support') : ''}`;
        if (!supported) notebook.reset();
        book.hidden = !supported;
        setReady(ready);
        panelLink.textContent = t('探究ノートで助言を検討する', 'Review advice in my notebook');
        book.innerHTML = `<i class="fas fa-book-open" aria-hidden="true"></i> ${t('探究ノート', 'Inquiry notebook')}`;
        if (dialog.open) dialog.close();
    }

    settings.onclick = () => {
        const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
        dialog.innerHTML = `
            <form>
                <header><h2 id="lesson-title">${t('授業設定', 'Lesson settings')}</h2>
                    <button type="button" class="inquiry-close" aria-label="${t('閉じる', 'Close')}">×</button>
                </header>
                <p>${local
                    ? t('下のリンクはこの端末での確認用です。生徒に配るときは、授業で使うサイトでリンクをコピーしてください。', 'These links are for testing on this device. Copy classroom links from your hosted site.')
                    : t('この画面で試す表示を選びます。生徒には各群のリンクを配ってください。', 'Choose a view to try here. Share the corresponding links with students.')}</p>
                <div class="lesson-options"></div>
                <p class="inquiry-hint">${t('配付リンクでは切り替えボタンを表示しません。自動割り付けや回答の送信は行いません。', 'Shared links hide the switch. No automatic assignment or submission.')}</p>
                <output role="status"></output>
                <footer><button type="submit" class="inquiry-primary">${t('表示を切り替える', 'Apply view')}</button></footer>
            </form>`;
        dialog.querySelector('.inquiry-close').onclick = () => dialog.close();
        for (const [mode, label, note] of [
            ['standard', t('通常提示群', 'Standard group'), t('AI解釈補助と結果表の照合を使います。', 'Use AI interpretation and the table check.')],
            ['decision', t('判断支援群', 'Decision support group'), t('同じ機能に、助言と次の方針を記す探究ノートを加えます。', 'Also use a notebook to assess advice and plan the next step.')]
        ]) {
            const row = document.createElement('div');
            row.innerHTML = `
                <label><input type="radio" name="lesson" value="${mode}">${label}</label>
                <p>${note}</p>
                <div class="lesson-share">
                    <input type="text" aria-label="${label}${t('の配付リンク', ' link')}" readonly>
                    <button type="button" aria-label="${label}${t('のリンクをコピー', ' copy link')}">
                        <i class="far fa-copy" aria-hidden="true"></i> ${t('コピー', 'Copy')}
                    </button>
                </div>`;
            row.querySelector('input').checked = mode === preview;
            const field = row.querySelector('input[readonly]');
            const url = new URL(location.href);
            url.search = '';
            url.hash = 'lesson=' + mode;
            field.value = url.href;
            field.onclick = () => field.select();
            const status = dialog.querySelector('output');
            row.querySelector('button').onclick = async () => {
                try {
                    await copyTextToClipboard(field.value);
                    status.textContent = label + t('のリンクをコピーしました。', ' link copied.');
                } catch {
                    field.focus();
                    field.select();
                    status.textContent = t('選択したリンクを手動でコピーしてください。', 'Please copy the selected link manually.');
                }
            };
            dialog.querySelector('.lesson-options').append(row);
        }
        dialog.querySelector('form').onsubmit = event => {
            event.preventDefault();
            const selected = new FormData(event.target).get('lesson');
            if (selected !== preview && notebook.hasNotes()
                && !window.confirm(t('表示を変更すると探究ノートが消えます。切り替えますか？',
                    'Switching views clears the notebook. Continue?'))) return;
            preview = selected;
            refresh();
        };
        dialog.showModal();
    };
    window.addEventListener('hashchange', refresh);
    document.addEventListener('easystat:localechange', refresh);
    refresh();
    return { setReady, setPlan: notebook.setPlan, reset: notebook.reset };
}
