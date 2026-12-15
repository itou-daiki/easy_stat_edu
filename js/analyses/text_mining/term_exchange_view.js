import { bilingualHtml as t, escapeHtml } from '../../utils.js';
import { getLocale } from '../../i18n.js';
import { copyTextToClipboard, openChatGPT } from '../../chatgpt_handoff.js';
import { buildTermPrompt, exportableTerms, readTermGroups } from './term_exchange.js';

const errors = {
    format: ['返答の [ から ] までを貼り付けてください。', 'Paste the JSON from the opening [ to the closing ].'],
    limit: ['1回に200組、10万文字までです。', 'Paste up to 200 groups and 100,000 characters at a time.'],
    unknown: ['一覧にない語があります。', 'A term is not on the list.'],
    separate: ['別の語として扱う設定です。変更するには「候補に戻す」を選んでください。', 'Marked as separate. Select Review again to change this decision.'],
    duplicate: ['同じ語が重複しています。', 'A term is repeated.'],
    overlap: ['別の組と語が重複しています。', 'A term occurs in another group.'],
    shape: ['1組に2〜10語を指定してください。', 'Use 2 to 10 terms per group.']
};

export function renderTermExchange(root, { index, groups, separate, members, examples, counts, merge }) {
    const vocabulary = exportableTerms(index, groups);
    const allowed = new Set(vocabulary);
    root.innerHTML = `
        <div class="tm-exchange-steps">
            <div>
                <label for="tm-share-terms">1. ChatGPTに渡す語</label>
                <p>${t('原文は含みません。名前・学校名など、外部に出せない語は行ごと削除してください。',
                    'No source sentences. Remove any private terms, including names and schools, one line at a time.')}</p>
                <textarea id="tm-share-terms" data-export-terms rows="5" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
                <label class="tm-share-consent"><input type="checkbox" data-reviewed>
                    ${t('この語の一覧を外部に渡してよいことを確認しました', 'I have checked that these terms can be shared.')}</label>
                <div class="tm-review-tools">
                    <button type="button" data-open-chatgpt disabled><i class="fas fa-external-link-alt" aria-hidden="true"></i> ChatGPTに依頼</button>
                    <button type="button" data-copy-prompt disabled><i class="fas fa-copy" aria-hidden="true"></i> 依頼文をコピー</button>
                </div>
                <p>${t('「ChatGPTに依頼」は語の一覧を含むリンクを開きます。閲覧履歴に残したくない場合はコピーを使ってください。',
                    'The ChatGPT link includes the listed terms in its URL. Use Copy prompt to keep them out of browser history.')}</p>
                <div data-share-status role="status"></div>
            </div>
            <div>
                <label for="tm-chatgpt-reply">2. ChatGPTの返答</label>
                <p>${t('返答を貼り付けて、同じ意味で使われているか原文で確かめます。', 'Paste the reply and compare how each term appears in the original text.')}</p>
                <textarea id="tm-chatgpt-reply" data-term-reply rows="5" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder='[["スマートフォン","スマホ"]]'></textarea>
                <button type="button" data-preview-groups>候補を確認</button>
            </div>
        </div>
        <div data-import-status role="status"></div>
        <div data-groups></div>`;
    const find = selector => root.querySelector(selector);
    const terms = find('[data-export-terms]');
    const reviewed = find('[data-reviewed]');
    const reply = find('[data-term-reply]');
    const shareStatus = find('[data-share-status]');
    const importStatus = find('[data-import-status]');
    const results = find('[data-groups]');
    const open = find('[data-open-chatgpt]');
    const copy = find('[data-copy-prompt]');
    terms.value = vocabulary.join('\n');

    const selectedWords = () => [...new Set(terms.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean))];
    function checkList() {
        const words = selectedWords();
        const valid = words.length >= 2 && words.every(word => allowed.has(word));
        copy.disabled = open.disabled = !reviewed.checked || !valid;
        if (vocabulary.length < 2) {
            reviewed.disabled = true;
            shareStatus.innerHTML = t('固有名詞などを除くと2語未満です。「2語を比較」で原文を確認してください。',
                'Fewer than two terms remain after filtering proper names and other exclusions. Use Compare two terms instead.');
            return;
        }
        shareStatus.innerHTML = valid ? t(`${words.length}語`, `${words.length} terms`)
            : t('一覧には、抽出された語を1行に1語ずつ、2語以上残してください。', 'Keep at least two extracted terms, one per line.');
    }
    checkList();
    reviewed.onchange = checkList;
    function clearPreview() {
        results.replaceChildren();
        importStatus.replaceChildren();
    }
    terms.oninput = () => {
        reviewed.checked = false;
        clearPreview();
        checkList();
    };
    reply.oninput = clearPreview;

    const prompt = () => buildTermPrompt(selectedWords().filter(word => allowed.has(word)), getLocale());
    open.onclick = async () => {
        const { opened, fitsInUrl, copied } = await openChatGPT(prompt());
        if (!opened) {
            shareStatus.innerHTML = t('タブが開かない場合は「依頼文をコピー」を使ってください。', 'If the tab did not open, use Copy prompt.');
        } else if (fitsInUrl) {
            shareStatus.innerHTML = t('ChatGPTの返答を「2. ChatGPTの返答」に貼り付けてください。', 'Paste the reply into step 2.');
        } else {
            shareStatus.innerHTML = copied
                ? t('一覧が長いためコピーしました。ChatGPTに貼り付けて送信してください。', 'This list was too long for a link. The prompt was copied; paste it into ChatGPT.')
                : t('一覧が長く、コピーもできませんでした。語を減らしてください。', 'The prompt is too long and copying failed. Shorten the list.');
        }
    };
    copy.onclick = async () => {
        try {
            await copyTextToClipboard(prompt());
            shareStatus.innerHTML = t('コピーしました。ChatGPTに貼り付けて送信してください。', 'Copied. Paste the prompt into ChatGPT.');
        } catch {
            shareStatus.innerHTML = t('コピーできません。ブラウザの許可を確認してください。', 'Copy failed. Check browser permissions.');
        }
    };

    find('[data-preview-groups]').onclick = () => {
        clearPreview();
        const data = readTermGroups(reply.value, selectedWords().filter(word => allowed.has(word)), separate);
        if (data.error) {
            importStatus.innerHTML = t(...errors[data.error]);
            return;
        }
        const proposed = data.groups;
        if (data.rejected.length) {
            importStatus.innerHTML = data.rejected.map(({row,reason}) => `<div>${t(
                `${row}組目は対象外：${errors[reason][0]}`, `Skipped group ${row}: ${errors[reason][1]}`)}</div>`).join('');
        }
        if (!proposed.length) {
            importStatus.insertAdjacentHTML('beforeend', data.rejected.length
                ? t('取り込める候補はありません。返答を修正して「候補を確認」を押してください。', 'No groups to review. Correct the reply and choose Review suggestions.')
                : t('候補はありません。気になる語は「2語を比較」で確認できます。', 'No suggestions. Use Compare two terms to check individual words.'));
            return;
        }
        results.innerHTML = `
            <h5>${t('3. まとめる組を選択', '3. Choose groups to merge')}</h5>
            ${proposed.map((group, i) => {
                const all = group.flatMap(members);
                return `<div class="tm-exchange-row">
                    <div class="tm-review-tools">
                        <label><input type="checkbox" data-choose-group>
                            <span data-i18n-ignore>${all.map(escapeHtml).join(' / ')}</span></label>
                        <span>${counts(all)}</span>
                        <label>代表語
                            <select data-representative data-i18n-ignore>
                                ${all.map(word => `<option>${escapeHtml(word)}</option>`).join('')}
                            </select>
                        </label>
                        <button type="button" data-examples="${i}" aria-expanded="false">原文を比較</button>
                    </div>
                    <div class="tm-review-examples" hidden></div>
                </div>`;
            }).join('')}
            <div class="tm-review-tools"><button type="button" data-apply-groups disabled>選んだ組をまとめて再集計</button>
                <span data-selected-count role="status"></span>
            </div>`;
        const checks = [...results.querySelectorAll('[data-choose-group]')];
        const apply = find('[data-apply-groups]');
        const updateCount = () => {
            const total = checks.filter(box => box.checked).length;
            apply.disabled = !total;
            find('[data-selected-count]').innerHTML = t(`${proposed.length}組中${total}組を選択`, `${total} of ${proposed.length} selected`);
        };
        checks.forEach(box => { box.onchange = updateCount; });
        updateCount();
        results.querySelectorAll('[data-examples]').forEach(button => {
            button.onclick = () => {
                const panel = button.closest('.tm-exchange-row').querySelector('.tm-review-examples');
                if (panel.hidden) panel.innerHTML = examples(proposed[button.dataset.examples].flatMap(members));
                panel.hidden = !panel.hidden;
                button.setAttribute('aria-expanded', String(!panel.hidden));
            };
        });
        apply.onclick = () => {
            const selected = [];
            checks.forEach((box, i) => {
                if (!box.checked) return;
                const row = box.closest('.tm-exchange-row');
                selected.push({ terms: proposed[i], label: row.querySelector('select').value });
            });
            if (selected.length) merge(selected);
        };
    };
}
