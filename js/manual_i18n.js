import { illustrateGuide } from './manual_figures.js?v=20261226-pictures';
import { getLocale } from './i18n.js?v=20261215-review';
import { MANUAL_CONTENT_EN, MANUAL_SIDEBAR_EN } from './manual_content_en.js?v=20261226-pictures';

let japaneseSidebarHtml = '';
let japaneseContentHtml = '';

function renderManualLocale() {
    const sidebar = document.querySelector('.sidebar');
    const content = document.querySelector('.content-area');
    if (!sidebar || !content) return;

    if (getLocale() === 'en') {
        sidebar.innerHTML = MANUAL_SIDEBAR_EN;
        content.innerHTML = MANUAL_CONTENT_EN;
    } else {
        sidebar.innerHTML = japaneseSidebarHtml;
        content.innerHTML = japaneseContentHtml;
    }
    illustrateGuide(content, getLocale());
}

export function initializeManualI18n() {
    const sidebar = document.querySelector('.sidebar');
    const content = document.querySelector('.content-area');
    if (!sidebar || !content) return;

    japaneseSidebarHtml = sidebar.innerHTML;
    japaneseContentHtml = content.innerHTML;
    renderManualLocale();
    document.addEventListener('easystat:localechange', renderManualLocale);
}
