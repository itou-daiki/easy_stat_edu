import { bilingualHtml, escapeHtml } from '../../utils.js';
import { findSplitTerms, indexTerms, suggestPairs, groupTerms } from './vocabulary.js';
import { renderTermExchange } from './term_exchange_view.js';

const term = word => `<b data-i18n-ignore>${escapeHtml(word)}</b>`;
const labels = words => words.map(term).join(' / ');
const counts = (tf, df) => bilingualHtml(`${tf}回・${df}文書`,
    `${tf} ${tf === 1 ? 'use' : 'uses'} in ${df} ${df === 1 ? 'document' : 'documents'}`);

// Token offsets refer to the NFKC input, but examples and KWIC must show the original writing.
export function highlightTokens(original, tokens) {
    const normalized = original.normalize('NFKC');
    const offsets = [];
    if (normalized !== original) {
        let index = 0;
        for (const [chunk] of original.matchAll(/.[\p{M}ﾞﾟ]*/gsu)) {
            const length = chunk.normalize('NFKC').length;
            for (let i = 0; i < length; i++) offsets.push(index);
            index += chunk.length;
        }
        offsets.push(original.length);
        if (offsets.length !== normalized.length + 1) return escapeHtml(original);
    }
    let cursor = 0;
    let html = '';
    for (const token of tokens) {
        const start = offsets[token.start] ?? token.start;
        const endIndex = token.start + token.surface.length;
        const end = offsets[endIndex] ?? endIndex;
        if (!Number.isInteger(start) || start < cursor || end <= start) continue;
        html += escapeHtml(original.slice(cursor, start));
        html += `<mark class="kwic-keyword">${escapeHtml(original.slice(start, end))}</mark>`;
        cursor = end;
    }
    return html + escapeHtml(original.slice(cursor));
}

export function createTermReview(root, onChange) {
    const summary = root.querySelector('summary');
    const body = root.querySelector('fieldset');
    let source;
    let index;
    let pairs;
    let splitTerms;
    let groups;
    let separate;
    let current;

    const members = word => groups.find(group => group.includes(word)) || [word];
    const groupOf = word => members(word)[0];
    const pairKey = terms => JSON.stringify(terms.map(groupOf).sort());

    function combinedCounts(words) {
        const total = words.reduce((sum, word) => sum + index.get(word).count, 0);
        const documents = new Set(words.flatMap(word => [...index.get(word).documents]));
        return counts(total, documents.size);
    }

    function examples(words) {
        return words.map(word => {
            const info = index.get(word);
            return `<div><strong>${term(word)}</strong>　${counts(info.count, info.documents.size)}
                ${info.examples.map(sentence => `<p data-i18n-ignore>${highlightTokens(sentence.original,
                    sentence.tokens.filter(token => token.term === word))}</p>`).join('')}
            </div>`;
        }).join('');
    }

    function merge(selections) {
        for (const { terms, label } of selections) {
            const joined = terms.flatMap(members);
            groups = groups.filter(group => !joined.includes(group[0]));
            groups.push([label, ...joined.filter(word => word !== label)]);
        }
        onChange();
    }

    function reset() {
        source = null;
        groups = [];
        separate = new Map();
        index = new Map();
        pairs = [];
        splitTerms = [];
        current = null;
        root.open = false;
        root.hidden = true;
        body.replaceChildren();
        summary.replaceChildren();
    }

    function use(items, settings) {
        source = items;
        index = indexTerms(items);
        pairs = suggestPairs(index);
        splitTerms = findSplitTerms(items, index, settings);
        groups = groups.filter(group => group.every(word => index.has(word)));
        for (const [key, pair] of separate) {
            if (!pair.terms.every(word => index.has(word))) separate.delete(key);
        }
        root.hidden = index.size < 2 && splitTerms.length === 0;
        refresh();
    }

    function refresh(toggleOnly = false) {
        const skippedPairs = [...separate.values()];
        const seen = new Set(skippedPairs.map(pair => pairKey(pair.terms)));
        const pending = pairs.filter(({terms}) => {
            const key = pairKey(terms);
            if (seen.has(key) || groupOf(terms[0]) === groupOf(terms[1])) return false;
            seen.add(key);
            return true;
        });
        const first = pending[0];
        const title = bilingualHtml('同義語・表記ゆれの確認', 'Review synonyms and spellings');
        const question = first && !root.open ? bilingualHtml(
            `「${term(first.terms[0])}」と「${term(first.terms[1])}」を同じ語として数えますか？`,
            `Count ${term(first.terms[0])} and ${term(first.terms[1])} as one term?`
        ) : !root.open && splitTerms.length ? bilingualHtml(
            `「${term(splitTerms[0][0])}」が分かれています`,
            `${term(splitTerms[0][0])} is split into parts`) : '';
        summary.innerHTML = `${title} ${question}${groups.length ? bilingualHtml(
            `（${groups.length}組を統合中）`, ` (${groups.length} merged)`) : ''}`;
        if (toggleOnly && body.childElementCount) return;
        if (!root.open || root.hidden) {
            body.replaceChildren();
            return;
        }
        current = first;
        const list = groups.map((group, i) => `<li>
            <span>${labels(group.slice(1))} → ${term(group[0])}</span>
            <button type="button" data-undo="${i}">統合を解除</button></li>`).join('');
        const skipped = skippedPairs.map((pair, i) => `<li>
            <span>${labels(pair.terms)}</span>
            <button type="button" data-restore="${i}">候補に戻す</button></li>`).join('');
        body.innerHTML = `
            <div class="tm-review-modes" role="group" aria-label="同義語・表記ゆれの確認">
                <button type="button" data-review-mode="local" aria-pressed="true">2語を比較</button>
                <button type="button" data-review-mode="chatgpt" aria-pressed="false">ChatGPTで候補を探す</button>
            </div>
            <div data-local-review>
                ${splitTerms.map(([word, parts], i) => `<div class="tm-review-tools">
                    <span>${labels(parts)} → ${term(word)}</span>
                    <button type="button" data-force="${i}">1語として抽出</button>
                </div>`).join('')}
                <div class="tm-review-tools">
                    ${first ? `<label>候補
                        <select data-pairs data-i18n-ignore>
                            ${pending.map((pair, i) => `<option value="${i}">${i + 1}/${pending.length}　${pair.terms.map(escapeHtml).join(' / ')}</option>`).join('')}
                        </select></label>` : bilingualHtml('未確認の候補はありません。', 'No remaining suggestions.')}
                    <button type="button" data-manual>${bilingualHtml('自分で2語を選ぶ', 'Choose two terms')}</button>
                </div>
                <div class="tm-review-manual"></div>
                <div class="tm-review-pair" aria-live="polite"></div>
            </div>
            <div data-exchange hidden></div>
            ${list ? `<h5>まとめた語</h5><ul>${list}</ul>` : ''}
            ${skipped ? `<h5>別の語として扱う候補</h5><ul>${skipped}</ul>` : ''}`;
        const modes = body.querySelectorAll('[data-review-mode]');
        const exchange = body.querySelector('[data-exchange]');
        modes.forEach(mode => {
            mode.onclick = () => {
                const external = mode.dataset.reviewMode === 'chatgpt';
                modes.forEach(button => button.setAttribute('aria-pressed', String(button === mode)));
                body.querySelector('[data-local-review]').hidden = external;
                exchange.hidden = !external;
                if (external && !exchange.childElementCount) {
                    renderTermExchange(exchange, {
                        index, groups, members, examples, counts: combinedCounts, merge,
                        separate: skippedPairs.map(pair => pair.terms.map(groupOf))
                    });
                }
            };
        });
        const picker = body.querySelector('[data-pairs]');
        picker?.addEventListener('change', () => {
            body.querySelector('.tm-review-manual').replaceChildren();
            current = pending[picker.selectedIndex];
            showPair();
        });
        body.querySelector('[data-manual]').onclick = () => {
            if (picker) picker.selectedIndex = -1;
            const slot = body.querySelector('.tm-review-manual');
            const words = [...index.keys()].filter(word => groupOf(word) === word).sort(new Intl.Collator('ja').compare);
            if (words.length < 2) {
                slot.innerHTML = bilingualHtml('すべての語がまとまっています。', 'All terms have been grouped.');
                return;
            }
            const options = words.map(word => `<option value="${escapeHtml(word)}">${escapeHtml(word)}</option>`).join('');
            slot.innerHTML = [1,2].map(n => `<label>${bilingualHtml(`${n}語目`, `Term ${n}`)}
                <select data-i18n-ignore><option value="">-</option>${options}</select></label>`).join('');
            const inputs = [...slot.querySelectorAll('select')];
            const choose = () => {
                const terms = inputs.map(input => input.value);
                current = terms.every(Boolean) ? { terms, key: pairKey(terms) } : null;
                showPair();
            };
            slot.onchange = choose;
            inputs[0].focus();
            choose();
        };
        showPair();
    }

    function showPair() {
        const slot = body.querySelector('.tm-review-pair');
        if (!current) return slot.replaceChildren();
        const [left, right] = current.terms;
        if (groupOf(left) === groupOf(right)) {
            slot.innerHTML = bilingualHtml('異なる2語を選んでください。', 'Choose two different terms.');
            return;
        }
        if ([...separate.values()].some(pair => pairKey(pair.terms) === pairKey(current.terms))) {
            slot.innerHTML = bilingualHtml('この組み合わせは「別の語」を選択済みです。', 'These terms are marked to stay separate.');
            return;
        }
        const all = [...members(left), ...members(right)];
        slot.innerHTML = `
            <h5>${current.reason ? `<span>${current.reason}</span>　` : ''}${bilingualHtml(
                '今回の分析では、同じ意味で使われていますか？',
                'Do these terms mean the same thing in this analysis?')}</h5>
            <div class="tm-review-examples">${examples(current.terms)}</div>
            <div class="tm-review-tools">
                <label>まとめた後の表示名
                    <select data-label data-i18n-ignore>${all.map(word => `<option value="${escapeHtml(word)}">${escapeHtml(word)}</option>`).join('')}</select>
                </label>
                <span>${all.length > 2 ? labels(all) + '：' : ''}${combinedCounts(all)}</span>
                <button type="button" data-merge>まとめて再集計</button>
                <button type="button" data-skip>別の語として扱う</button>
            </div>`;
    }

    root.addEventListener('toggle', () => refresh(true));
    body.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || !button.matches('[data-force], [data-merge], [data-undo], [data-restore], [data-skip]') || body.disabled) return;
        const action = button.dataset;
        if ('force' in action) {
            onChange(splitTerms[Number(action.force)][0]);
        } else if ('merge' in action && current) {
            merge([{ terms: current.terms, label: body.querySelector('[data-label]').value }]);
        } else if ('undo' in action) {
            groups.splice(Number(action.undo), 1);
            onChange();
        } else {
            if ('restore' in action) {
                const restored = [...separate.values()][action.restore];
                separate.delete(restored.key);
                pairs = [restored, ...pairs.filter(pair => pair.key !== restored.key)];
            }
            if ('skip' in action && current) separate.set(current.key, current);
            refresh();
            summary.focus();
        }
    });
    reset();
    return {
        reset, use,
        items: () => groupTerms(source, groups),
        refresh,
        setBusy: busy => { body.disabled = busy; },
        applied: () => groups.length ? `<p class="tm-method-note">${bilingualHtml('まとめた語', 'Grouped terms')}:
            ${groups.map(group => `${labels(group.slice(1))} → ${term(group[0])}`).join(' / ')}</p>` : ''
    };
}
