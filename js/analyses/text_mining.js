import { responseLabel } from '../utils/contingency_rows.js';
import {
    renderDataOverview,
    escapeHtml,
    createVariableSelector,
    createAnalysisButton,
    bilingualHtml
} from '../utils.js';
import {
    initTokenizer,
    downloadCanvasAsImage,
    getTokenizer,
    getTokenizerInfo,
    buildAnalyzedItem,
    computeTermMetrics,
    computeCategorySpecificity,
    buildGroupComparisonRows,
    suggestForceTerms
} from './text_mining/helpers.js';
import {
    displayWordCloud,
    plotCooccurrenceNetwork,
    POS_STYLES
} from './text_mining/visualization.js';
import { loadScriptOnce, loadStylesheetOnce } from '../resource_loader.js';
import { getLocale } from '../i18n.js';
import { createTermReview, highlightTokens } from './text_mining/term_review.js';

const WORD_CLOUD_URL = 'https://cdnjs.cloudflare.com/ajax/libs/wordcloud2.js/1.2.2/wordcloud2.min.js';
const VIS_NETWORK_STYLE_URL = 'https://unpkg.com/vis-network@9.1.9/styles/vis-network.min.css';
const VIS_NETWORK_SCRIPT_URL = new URL('../lib/vis-network.min.js', import.meta.url).href;
const TINY_SEGMENTER_SCRIPT_URL = new URL('../lib/tiny-segmenter.js', import.meta.url).href;

async function ensureTextMiningLibraries(updateStatus) {
    updateStatus?.('可視化ライブラリを読み込み中...');
    const resources = [
        loadScriptOnce(WORD_CLOUD_URL, { isReady: () => typeof window.WordCloud === 'function' }),
        loadScriptOnce(VIS_NETWORK_SCRIPT_URL, { isReady: () => Boolean(window.vis?.Network) }),
        loadStylesheetOnce(VIS_NETWORK_STYLE_URL)
    ];
    if (typeof globalThis.Intl?.Segmenter !== 'function') {
        resources.push(loadScriptOnce(TINY_SEGMENTER_SCRIPT_URL, {
            isReady: () => typeof window.TinySegmenter === 'function'
        }));
    }
    try {
        await Promise.all(resources);
    } catch (error) {
        throw new Error(`テキストマイニングの描画機能を準備できませんでした。通信状態を確認して再実行してください。 (${error.message})`);
    }
}

const POS_ORDER = [
    'noun',
    'proper_noun',
    'verbal_noun',
    'adjectival_noun',
    'verb',
    'adjective',
    'adverb',
    'adnominal',
    'interjection',
    'alnum',
    'other'
];

function sanitizeId(value) {
    return String(value)
        .normalize('NFKC')
        .replace(/[^\w\u3040-\u30ff\u3400-\u9fff-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'category';
}

function parseTermList(value) {
    return [...new Set(
        String(value || '')
            .split(/[\n\r,、;；]+/)
            .map(term => term.normalize('NFKC').trim())
            .filter(Boolean)
    )];
}

function clampInteger(value, fallback, min, max) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

function clampNumber(value, fallback, min, max) {
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

function readAnalysisSettings() {
    return {
        minFrequency: clampInteger(document.getElementById('tm-min-frequency')?.value, 2, 1, 1000),
        pos: new Set([...document.querySelectorAll('#tm-pos-filter input:checked')].map(input => input.value)),
        networkTermLimit: clampInteger(document.getElementById('tm-network-term-limit')?.value, 35, 10, 80),
        networkEdgeLimit: clampInteger(document.getElementById('tm-network-edge-limit')?.value, 60, 1, 200),
        minCooccurrence: clampInteger(document.getElementById('tm-min-cooccurrence')?.value, 1, 1, 100),
        minDf: clampInteger(document.getElementById('tm-min-df')?.value, 1, 1, 100000),
        standardize: document.getElementById('tm-standardize').checked,
        networkFilterMode: document.getElementById('tm-network-filter-mode')?.value === 'threshold'
            ? 'threshold'
            : 'top',
        minJaccard: clampNumber(document.getElementById('tm-min-jaccard')?.value, 0.2, 0, 1),
        cooccurrenceUnit: document.getElementById('tm-cooccurrence-unit')?.value === 'document'
            ? 'document'
            : 'sentence',
        stopWords: new Set(parseTermList(document.getElementById('tm-stop-words')?.value)),
        forceTerms: parseTermList(document.getElementById('tm-force-terms')?.value),
        mergeCompounds: document.getElementById('tm-merge-compounds')?.checked !== false
    };
}

function analyzeWithMeCab(rows, options, updateStatus, results) {
    const english = getLocale() === 'en';
    updateStatus(english ? 'Loading MeCab dictionary…' : 'MeCab辞書を読み込み中…');
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./text_mining/mecab_worker.js?v=20261215-review', import.meta.url), { type: 'module' });
        let timer;
        const finish = items => {
            worker.terminate();
            window.clearTimeout(timer);
            delete results.__stopMining;
            if (items) resolve(items);
            else reject(new Error(english
                ? 'MeCab could not finish. Retry or choose fast segmentation.'
                : 'MeCabで解析できませんでした。再試行するか「高速分かち書き」を選んでください。'));
        };
        results.__stopMining = () => finish([]);
        const armTimeout = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => finish(), 45000);
        };
        armTimeout();
        worker.onerror = () => finish();
        worker.onmessage = ({data}) => {
            if (data.progress) {
                armTimeout();
                updateStatus(`MeCab  ${data.progress} / ${rows.length}`);
            } else finish(data.items);
        };
        worker.postMessage({rows, options});
    });
}

function yieldToBrowser() {
    return new Promise(resolve => window.setTimeout(resolve, 0));
}

async function analyzeItemsInChunks(rawItems, tokenizer, extractionOptions, updateStatus) {
    const items = [];
    const total = rawItems.length;
    let batchStartedAt = performance.now();

    await yieldToBrowser();
    for (let index = 0; index < total; index++) {
        items.push(buildAnalyzedItem(rawItems[index], tokenizer, extractionOptions));

        const processed = index + 1;
        const shouldYield = processed === total
            || processed % 24 === 0
            || performance.now() - batchStartedAt >= 12;
        if (!shouldYield) continue;

        const progress = Math.round(processed / total * 100);
        updateStatus?.(`テキストを解析中... ${progress}%`);
        if (processed < total) {
            await yieldToBrowser();
            batchStartedAt = performance.now();
        }
    }

    return items;
}

function buildPartOfSpeechLookup(items) {
    const counts = Object.create(null);
    items.forEach(item => {
        item.tokens.forEach(token => {
            if (!counts[token.term]) counts[token.term] = {};
            counts[token.term][token.pos] = (counts[token.term][token.pos] || 0) + 1;
        });
    });

    return Object.fromEntries(Object.entries(counts).map(([term, posCounts]) => {
        const pos = Object.entries(posCounts)
            .sort((a, b) => b[1] - a[1] || POS_ORDER.indexOf(a[0]) - POS_ORDER.indexOf(b[0]))[0]?.[0]
            || 'other';
        return [term, pos];
    }));
}

function formatPValue(value) {
    if (!Number.isFinite(value)) return '-';
    if (value < 0.001) return '&lt; .001';
    return value.toFixed(3).replace(/^0/, '');
}

function openKwicPanel(word, items) {
    const matches = [];
    items.forEach(item => {
        item.sentences.forEach(sentence => {
            const matchingTokens = sentence.tokens.filter(token => token.term === word);
            if (matchingTokens.length === 0) return;
            matches.push({
                sourceId: item.id,
                original: sentence.original,
                tokens: matchingTokens
            });
        });
    });

    const panel = document.getElementById('kwic-panel');
    const overlay = document.getElementById('kwic-overlay');
    const content = document.getElementById('kwic-content');
    if (!panel || !overlay || !content) return;

    const documentCount = new Set(matches.map(match => match.sourceId)).size;
    content.innerHTML = `
        <div class="kwic-summary">
            <strong>「${escapeHtml(word)}」</strong>
            <span>${matches.length}文・${documentCount}文書</span>
        </div>
        <ol class="kwic-list">
            ${matches.slice(0, 200).map(match => `
                <li class="kwic-item">
                    <span class="kwic-source">文書 ${match.sourceId + 1}</span>
                    <span data-i18n-ignore>${highlightTokens(match.original, match.tokens)}</span>
                </li>
            `).join('')}
        </ol>
        ${matches.length > 200
            ? '<p class="tm-muted">表示は先頭200文までです。</p>'
            : ''}
    `;
    panel.classList.add('open');
    overlay.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
}

function closeKwicPanel() {
    const panel = document.getElementById('kwic-panel');
    const overlay = document.getElementById('kwic-overlay');
    panel?.classList.remove('open');
    overlay?.classList.remove('open');
    panel?.setAttribute('aria-hidden', 'true');
}

function renderSummary(items, metrics, tokenizerInfo) {
    const sentenceCount = items.reduce((sum, item) => sum + item.sentences.length, 0);
    const totalTerms = Object.values(metrics.termFreq).reduce((sum, value) => sum + value, 0);
    const zeroTermDocuments = items.filter(item => item.terms.length === 0).length;
    const warning = tokenizerInfo.warning
        ? `<div class="tm-engine-warning">${escapeHtml(tokenizerInfo.warning)}</div>`
        : '';

    return `
        <div class="tm-summary-strip">
            <div><span>文書</span><strong>${items.length}</strong></div>
            <div><span>文</span><strong>${sentenceCount}</strong></div>
            <div><span>抽出語</span><strong>${totalTerms}</strong></div>
            <div><span>異なり語</span><strong>${Object.keys(metrics.termFreq).length}</strong></div>
            <div><span>解析器</span><strong class="tm-engine-name">${escapeHtml(tokenizerInfo.label)}</strong></div>
        </div>
        ${zeroTermDocuments > 0
            ? `<div class="tm-method-note">${zeroTermDocuments}文書は、抽出条件を満たす語が0件でした。</div>`
            : ''}
        ${warning}
    `;
}

function renderTermTable(metrics, posByWord, minFrequency, prefix) {
    const tfidfMap = new Map(metrics.termTfIdf);
    const rows = Object.entries(metrics.termFreq)
        .filter(([, frequency]) => frequency >= minFrequency)
        .sort((a, b) =>
            b[1] - a[1]
            || (metrics.termDf[b[0]] || 0) - (metrics.termDf[a[0]] || 0)
            || a[0].localeCompare(b[0], 'ja')
        )
        .slice(0, 150);

    return `
        <section class="tm-result-panel">
            <div class="tm-panel-heading">
                <div>
                    <h6>抽出語リスト（出現回数順）</h6>
                    <p>TF＝出現回数、DF＝その語を含む文書数。語を押すとKWICを表示します。</p>
                </div>
                <span class="tm-count-badge">${rows.length}語表示</span>
            </div>
            <div class="tm-table-scroll">
                <table class="data-table tm-term-table">
                    <thead>
                        <tr>
                            <th>語</th>
                            <th>品詞</th>
                            <th>TF</th>
                            <th>DF</th>
                            <th>文書率</th>
                            <th>TF-IDF合計</th>
                        </tr>
                    </thead>
                    <tbody id="${prefix}-term-table-body">
                        ${rows.length > 0 ? rows.map(([word, frequency]) => {
                            const pos = posByWord[word] || 'other';
                            const posStyle = POS_STYLES[pos] || POS_STYLES.other;
                            return `
                                <tr>
                                    <td>
                                        <button type="button" class="tm-term-link" data-term="${escapeHtml(word)}">
                                            ${escapeHtml(word)}
                                        </button>
                                    </td>
                                    <td>
                                        <span class="tm-pos-label">
                                            <i style="background:${posStyle.color};"></i>${posStyle.label}
                                        </span>
                                    </td>
                                    <td>${frequency}</td>
                                    <td>${metrics.termDf[word] || 0}</td>
                                    <td>${((metrics.termDocumentRate[word] || 0) * 100).toFixed(1)}%</td>
                                    <td>${(tfidfMap.get(word) || 0).toFixed(4)}</td>
                                </tr>
                            `;
                        }).join('') : `
                            <tr><td colspan="6">最小出現数を満たす語がありません。</td></tr>
                        `}
                    </tbody>
                </table>
            </div>
        </section>
    `;
}

function renderCategoryFeatureTable(rows, category, minFrequency, termFreq) {
    const visibleRows = (rows || [])
        .filter(row => row.z > 0 && (termFreq[row.term] || 0) >= minFrequency)
        .sort((a, b) => b.jaccard - a.jaccard || b.z - a.z)
        .slice(0, 40);
    const significantCount = visibleRows.filter(row => row.q < 0.05).length;

    return `
        <section class="tm-result-panel tm-feature-panel">
            <div class="tm-panel-heading">
                <div>
                    <h6>「${escapeHtml(category)}」の特徴語</h6>
                    <p>他群より文書率の高い語をJaccard係数順に表示します。zは他群との差の目安です。</p>
                </div>
                <span class="tm-count-badge">FDR 5%: ${significantCount}語</span>
            </div>
            <div class="tm-table-scroll">
                <table class="data-table tm-feature-table">
                    <thead>
                        <tr>
                            <th>語</th>
                            <th>カテゴリ内</th>
                            <th>その他</th>
                            <th>Jaccard</th>
                            <th>z</th>
                            <th>q</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${visibleRows.length > 0 ? visibleRows.map(row => `
                            <tr class="${row.q < 0.05 ? 'tm-significant-row' : ''}">
                                <td><button type="button" class="tm-term-link" data-term="${escapeHtml(row.term)}">${escapeHtml(row.term)}</button></td>
                                <td>${(row.categoryRate * 100).toFixed(1)}%</td>
                                <td>${(row.outsideRate * 100).toFixed(1)}%</td>
                                <td>${row.jaccard.toFixed(3)}</td>
                                <td>${row.z.toFixed(2)}</td>
                                <td>${formatPValue(row.q)}</td>
                            </tr>
                        `).join('') : `
                            <tr><td colspan="6">比較可能な特徴語がありません。</td></tr>
                        `}
                    </tbody>
                </table>
            </div>
            <div class="tm-table-footnote">
                qはBenjamini-Hochberg法で多重比較を補正。q &lt; .05の行を強調しています。
            </div>
        </section>
    `;
}

function formatComparisonQ(value) {
    if (!Number.isFinite(value)) return 'q=-';
    if (value < 0.001) return 'q<.001';
    return `q=${value.toFixed(3).replace(/^0/, '')}`;
}

function renderGroupComparison(rows, categories, groupSizes, posByWord) {
    if (!rows.length) {
        return `
            <section class="tm-result-panel tm-group-comparison-panel">
                <div class="tm-panel-heading">
                    <div>
                        <h6>群間比較</h6>
                        <p>現在の抽出条件では、群間で比較できる語がありません。</p>
                    </div>
                </div>
            </section>
        `;
    }

    const categoryNames = categories.map(category => String(category));
    return `
        <section class="tm-result-panel tm-group-comparison-panel" data-comparison-mode="rate">
            <div class="tm-panel-heading">
                <div>
                    <h6>群間比較</h6>
                    <p>同じ語を全群で横に並べています。語を押すと全群のKWICを表示します。</p>
                </div>
                <span class="tm-count-badge">差の大きい上位${rows.length}語</span>
            </div>
            <div class="tm-comparison-toolbar">
                <div class="tm-segmented-control" role="group" aria-label="群間比較の表示指標">
                    <button type="button" class="active" data-comparison-mode="rate" aria-pressed="true">文書率</button>
                    <button type="button" data-comparison-mode="z" aria-pressed="false">特徴度 z</button>
                </div>
                <div class="tm-comparison-legend tm-comparison-rate-legend">
                    青い帯が長いほど、その語を含む文書の割合が高い群です。
                </div>
                <div class="tm-comparison-legend tm-comparison-z-legend" hidden>
                    <span><i class="tm-z-positive-swatch"></i>期待より多い</span>
                    <span><i class="tm-z-negative-swatch"></i>期待より少ない</span>
                    <span>* q &lt; .05</span>
                </div>
            </div>
            <div class="tm-table-scroll tm-comparison-scroll">
                <table class="data-table tm-comparison-table">
                    <thead>
                        <tr>
                            <th class="tm-comparison-term-column">語・品詞</th>
                            ${categoryNames.map(category => `
                                <th class="tm-comparison-group-header">
                                    ${escapeHtml(category)}
                                    <small>N=${groupSizes[category] || 0}</small>
                                </th>
                            `).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(row => {
                            const pos = posByWord[row.term] || 'other';
                            const posStyle = POS_STYLES[pos] || POS_STYLES.other;
                            return `
                                <tr>
                                    <th class="tm-comparison-term-column" scope="row">
                                        <button type="button" class="tm-term-link" data-term="${escapeHtml(row.term)}">
                                            ${escapeHtml(row.term)}
                                        </button>
                                        <span class="tm-pos-label">
                                            <i style="background:${posStyle.color};"></i>${posStyle.label}
                                        </span>
                                    </th>
                                    ${categoryNames.map(category => {
                                        const group = row.groups[category];
                                        const rate = Math.max(0, Math.min(1, group?.rate || 0));
                                        const z = Number(group?.z) || 0;
                                        const q = Number.isFinite(group?.q) ? group.q : 1;
                                        const count = group?.count || 0;
                                        const documents = group?.documentCount || groupSizes[category] || 0;
                                        return `
                                            <td class="tm-group-comparison-cell tm-rate-cell"
                                                data-rate="${rate}"
                                                data-z="${z}"
                                                data-q="${q}"
                                                data-count="${count}"
                                                data-documents="${documents}"
                                                style="--tm-rate-width:${(rate * 100).toFixed(1)}%;">
                                                <strong class="tm-group-value">${(rate * 100).toFixed(1)}%</strong>
                                                <small class="tm-group-detail">${count}/${documents}</small>
                                            </td>
                                        `;
                                    }).join('')}
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
            <div class="tm-table-footnote">
                文書率は語を1回以上含む文書の割合です。zとqは各群をその他すべての群と比較し、群ごとにFDR補正しています。
            </div>
        </section>
    `;
}

function setGroupComparisonMode(panel, mode) {
    const selectedMode = mode === 'z' ? 'z' : 'rate';
    panel.dataset.comparisonMode = selectedMode;
    panel.querySelectorAll('[data-comparison-mode]').forEach(button => {
        const active = button.dataset.comparisonMode === selectedMode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    panel.querySelector('.tm-comparison-rate-legend')?.toggleAttribute('hidden', selectedMode !== 'rate');
    panel.querySelector('.tm-comparison-z-legend')?.toggleAttribute('hidden', selectedMode !== 'z');

    panel.querySelectorAll('.tm-group-comparison-cell').forEach(cell => {
        const rate = Number(cell.dataset.rate) || 0;
        const z = Number(cell.dataset.z) || 0;
        const q = Number(cell.dataset.q);
        const count = Number(cell.dataset.count) || 0;
        const documents = Number(cell.dataset.documents) || 0;
        const value = cell.querySelector('.tm-group-value');
        const detail = cell.querySelector('.tm-group-detail');

        cell.classList.remove('tm-rate-cell', 'tm-z-positive', 'tm-z-negative', 'tm-z-neutral');
        if (selectedMode === 'rate') {
            cell.classList.add('tm-rate-cell');
            cell.style.setProperty('--tm-rate-width', `${Math.max(0, Math.min(100, rate * 100)).toFixed(1)}%`);
            value.textContent = `${(rate * 100).toFixed(1)}%`;
            detail.textContent = `${count}/${documents}`;
            return;
        }

        const zClass = z > 0.05 ? 'tm-z-positive' : z < -0.05 ? 'tm-z-negative' : 'tm-z-neutral';
        cell.classList.add(zClass);
        cell.style.setProperty('--tm-z-opacity', String(Math.min(0.72, 0.12 + Math.abs(z) / 5)));
        value.textContent = `${z > 0 ? '+' : ''}${z.toFixed(2)}${q < 0.05 ? ' *' : ''}`;
        detail.textContent = formatComparisonQ(q);
    });
}

function bindGroupComparison(panel, items) {
    if (!panel) return;
    panel.querySelectorAll('.tm-segmented-control [data-comparison-mode]').forEach(button => {
        button.addEventListener('click', () => {
            setGroupComparisonMode(panel, button.dataset.comparisonMode);
        });
    });
    bindTermLinks(panel, items);
}

function renderPartOfSpeechRanking(termFreq, posByWord, tokenizerInfo, minFrequency) {
    const grouped = Object.fromEntries(POS_ORDER.map(pos => [pos, []]));
    Object.entries(termFreq).forEach(([word, frequency]) => {
        if (frequency < minFrequency) return;
        const pos = posByWord[word] || 'other';
        grouped[pos].push({ word, frequency });
    });

    const columns = POS_ORDER
        .filter(pos => grouped[pos].length > 0)
        .map(pos => {
            const style = POS_STYLES[pos] || POS_STYLES.other;
            const rows = grouped[pos]
                .sort((a, b) => b.frequency - a.frequency || a.word.localeCompare(b.word, 'ja'))
                .slice(0, 10);
            return `
                <div class="tm-pos-column">
                    <div class="tm-pos-column-title">
                        <i style="background:${style.color};"></i>${style.label}
                    </div>
                    <ol>
                        ${rows.map(item => `
                            <li>
                                <button type="button" class="tm-term-link" data-term="${escapeHtml(item.word)}">${escapeHtml(item.word)}</button>
                                <span>${item.frequency}</span>
                            </li>
                        `).join('')}
                    </ol>
                </div>
            `;
        }).join('');

    return `
        <section class="tm-result-panel">
            <div class="tm-panel-heading">
                <div>
                    <h6>品詞別ランキング${tokenizerInfo.hasMorphology ? '' : '（推定）'}</h6>
                    <p>${tokenizerInfo.hasMorphology
                        ? '形態素解析の基本形と品詞タグを使用しています。'
                        : '高速分かち書きの語形から、大まかな品詞を推定しています。'}</p>
                </div>
            </div>
            <div class="tm-pos-grid">${columns || '<p>表示できる語がありません。</p>'}</div>
        </section>
    `;
}

function renderWordCloudPanel(id, title, subtitle) {
    return `
        <section class="tm-result-panel tm-visual-panel">
            <div class="tm-panel-heading tm-visual-heading">
                <div>
                    <h6>${escapeHtml(title)}</h6>
                    <p>${escapeHtml(subtitle)}</p>
                </div>
                <button type="button" class="download-btn" data-target="${id}" disabled title="PNG画像を保存" aria-label="${escapeHtml(title)}をPNG画像で保存">
                    <i class="fas fa-download"></i><span>画像保存</span>
                </button>
            </div>
            <canvas id="${id}" class="tm-wordcloud-canvas"></canvas>
            <div id="${id}-legend"></div>
        </section>
    `;
}

function renderNetworkPanel(id, settings, twoMode = false) {
    const unitLabel = settings.cooccurrenceUnit === 'document' ? '文書' : '文';
    const unitLabelEn = settings.cooccurrenceUnit === 'document' ? 'document' : 'sentence';
    const filterTextJa = settings.networkFilterMode === 'threshold'
        ? `Jaccard係数${settings.minJaccard.toFixed(2)}以上の関係`
        : 'Jaccard係数が強い関係';
    const filterTextEn = settings.networkFilterMode === 'threshold'
        ? `relationships with Jaccard coefficient ≥ ${settings.minJaccard.toFixed(2)}`
        : 'relationships with strong Jaccard coefficients';
    return `
        <section class="tm-result-panel tm-network-panel">
            <div class="tm-panel-heading tm-visual-heading">
                <div>
                    <h6>${twoMode ? '共起ネットワーク（語とカテゴリ）' : '共起ネットワーク'}</h6>
                    ${twoMode ? bilingualHtml(
                        '<p>四角と円を結ぶ線で、どの群にどの語が現れるかを比べます。線のない語や群は表示されません。</p>',
                        '<p>Lines connect groups (squares) with terms (circles). Unlinked groups and terms are hidden.</p>'
                    ) : bilingualHtml(
                        `<p>${unitLabel}単位で${filterTextJa}を表示します。ノードを押すとKWICを表示します。</p>`,
                        `<p>Shows ${filterTextEn} using ${unitLabelEn} units. Select a node to open KWIC.</p>`
                    )}
                </div>
                <button type="button" class="download-btn" data-target="${id}" disabled title="PNG画像を保存" aria-label="共起ネットワークをPNG画像で保存">
                    <i class="fas fa-download"></i><span>画像保存</span>
                </button>
            </div>
            <div id="${id}" class="tm-network-canvas"></div>
            <div id="${id}-legend"></div>
        </section>
    `;
}

function bindTermLinks(container, items) {
    container.querySelectorAll('.tm-term-link').forEach(button => {
        button.addEventListener('click', () => openKwicPanel(button.dataset.term, items));
    });
}

function drawNetwork(id, items, settings, termFreq, twoMode = false) {
    const units = items.flatMap(item => {
        const tokens = settings.cooccurrenceUnit === 'document'
            ? [item.terms] : item.sentences.map(sentence => sentence.terms);
        return twoMode ? tokens.map(tokens => ({category: item.category, tokens})) : tokens;
    });
    const df = new Map();
    for (const unit of units) {
        for (const word of new Set(twoMode ? unit.tokens : unit)) df.set(word, (df.get(word) || 0) + 1);
    }
    const terms = Object.keys(termFreq)
        .filter(word => termFreq[word] >= settings.minFrequency && df.get(word) >= settings.minDf)
        .sort((a, b) => termFreq[b] - termFreq[a] || df.get(b) - df.get(a) || a.localeCompare(b, 'ja'))
        .slice(0, settings.networkTermLimit);
    plotCooccurrenceNetwork(id, units, terms, termFreq, word => openKwicPanel(word, items), {
        twoMode,
        standardize: settings.standardize,
        maxEdges: settings.networkEdgeLimit,
        minCooccurrence: settings.minCooccurrence,
        filterMode: settings.networkFilterMode,
        threshold: settings.minJaccard,
        unitLabel: settings.cooccurrenceUnit === 'document' ? '文書' : '文'
    });
}

async function analyzeAndRender(items, container, prefix, context) {
    const metrics = prefix === 'overall' ? context.globalMetrics : computeTermMetrics(items.map(item => item.terms), {
        idfLookup: context.globalMetrics?.termIdf
    });
    const minFrequency = context.settings.minFrequency;
    const frequencyWords = Object.entries(metrics.termFreq)
        .filter(([, frequency]) => frequency >= minFrequency)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
    const tfidfWords = metrics.termTfIdf
        .filter(([word, value]) => value > 0 && (metrics.termFreq[word] || 0) >= minFrequency);
    const featureRows = context.categorySpecificity || [];
    const positiveFeatureWords = featureRows
        .filter(row => row.z > 0 && (metrics.termFreq[row.term] || 0) >= minFrequency)
        .map(row => [row.term, row.z]);
    const secondCloudIsFeature = Boolean(context.categoryName && positiveFeatureWords.length > 0);

    const frequencyCloudId = `${prefix}-wordcloud`;
    const secondCloudId = secondCloudIsFeature
        ? `${prefix}-wordcloud-feature`
        : `${prefix}-wordcloud-tfidf`;
    const networkId = `${prefix}-network`;

    container.insertAdjacentHTML('beforeend', `
        ${renderSummary(items, metrics, context.tokenizerInfo)}
        ${renderTermTable(metrics, context.posByWord, minFrequency, prefix)}
        ${context.categoryName
            ? renderCategoryFeatureTable(featureRows, context.categoryName, minFrequency, metrics.termFreq)
            : ''}
        ${renderPartOfSpeechRanking(metrics.termFreq, context.posByWord, context.tokenizerInfo, minFrequency)}
        <div class="tm-visual-grid">
            ${renderWordCloudPanel(
                frequencyCloudId,
                'ワードクラウド（出現回数）',
                '大きい語ほど、分析対象内で多く使われています。'
            )}
            ${renderWordCloudPanel(
                secondCloudId,
                secondCloudIsFeature
                    ? `ワードクラウド（「${context.categoryName}」の特徴度）`
                    : 'ワードクラウド（TF-IDF）',
                secondCloudIsFeature
                    ? '大きい語ほど、他カテゴリより相対的に多く出現します。有意性は特徴語表のq値で確認します。'
                    : '大きい語ほど、文書内で重要かつ全体では比較的珍しい語です。'
            )}
        </div>
        ${renderNetworkPanel(networkId, context.settings)}
    `);

    // 表は先に操作できるため、重い可視化の描画を待たずKWICを開けるようにする。
    bindTermLinks(container, items);

    const enableCloudSave = id => {
        const button = container.querySelector(`.download-btn[data-target="${id}"]`);
        if (!button) return;
        button.addEventListener('click', () => downloadCanvasAsImage(id));
        button.disabled = false;
    };
    const showKwic = word => openKwicPanel(word, items);
    context.updateStatus?.('頻度ワードクラウドを描画中...');
    await yieldToBrowser();
    if (!container.isConnected) return;
    await displayWordCloud(frequencyCloudId, frequencyWords, showKwic, {
        posByWord: context.posByWord,
        metricLabel: '出現回数が多い語ほど大きく表示'
    });

    enableCloudSave(frequencyCloudId);

    context.updateStatus?.('重要語ワードクラウドを描画中...');
    await yieldToBrowser();
    if (!container.isConnected) return;
    await displayWordCloud(
        secondCloudId,
        secondCloudIsFeature ? positiveFeatureWords : tfidfWords,
        showKwic,
        {
            posByWord: context.posByWord,
            metricLabel: secondCloudIsFeature
                ? '調整済み標準化残差 z が大きい語ほど大きく表示'
                : 'TF-IDF合計が大きい語ほど大きく表示'
        }
    );

    enableCloudSave(secondCloudId);

    context.updateStatus?.('共起ネットワークを描画中...');
    await yieldToBrowser();
    if (container.isConnected) drawNetwork(networkId, items, context.settings, metrics.termFreq);
    await yieldToBrowser();
}

function activateTab(tabId, renderCategorySections) {
    document.querySelectorAll('#analysis-results .tab-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.tabTarget === tabId);
        button.setAttribute('aria-selected', button.dataset.tabTarget === tabId ? 'true' : 'false');
    });
    document.querySelectorAll('#analysis-results .tab-content').forEach(content => {
        content.classList.toggle('active', content.id === tabId);
    });
    if (tabId === 'tm-category') renderCategorySections?.();
}

/** 今の入力（列または直接入力）から、分析する文書の配列を取り出す */
function omitNonresponse() {
    return !document.getElementById('tm-include-nonresponse')?.checked;
}

function collectInputTexts(currentData) {
    const inputMode = document.querySelector('[data-tm-input-mode].active')?.dataset.tmInputMode || 'column';
    if (inputMode === 'direct') {
        return String(document.getElementById('tm-direct-text')?.value || '')
            .split(/\r\n|\r|\n/)
            .map(text => text.trim())
            .filter(Boolean);
    }
    const textVar = document.getElementById('text-var')?.value;
    if (!textVar) return [];
    const omit = omitNonresponse();
    return (currentData || [])
        .filter(row => !omit || !responseLabel(row[textVar]))
        .map(row => (row[textVar] == null ? '' : String(row[textVar]).trim()))
        .filter(Boolean);
}

// 自動で追加したおすすめ語の記録（利用者が消した語を、次の実行で戻さないため）
const autoSuggestState = { source: null, added: new Set(), removed: new Set() };

function currentInputSource() {
    const inputMode = document.querySelector('[data-tm-input-mode].active')?.dataset.tmInputMode || 'column';
    return inputMode === 'direct' ? 'direct' : `column:${document.getElementById('text-var')?.value || ''}`;
}

async function ensureLocalTokenizer() {
    if (getTokenizer()) return;
    if (typeof globalThis.Intl?.Segmenter !== 'function') {
        await loadScriptOnce(TINY_SEGMENTER_SCRIPT_URL, {
            isReady: () => typeof window.TinySegmenter === 'function'
        });
    }
    await initTokenizer();
}

/**
 * おすすめの強制抽出語を探して、強制抽出語の欄へ追加する。
 * auto = true（分析の実行時）のときは、
 *   - テキストの列を変えたら、前の列のために自動で入れた語を取り除く
 *   - 自動で入れた後に利用者が消した語は、もう一度入れない
 *   - 候補がなければ何も表示しない
 */
async function addSuggestedForceTerms(currentData, { auto = false } = {}) {
    const isEnglish = getLocale() === 'en';
    const status = document.getElementById('tm-suggest-status');
    const textarea = document.getElementById('tm-force-terms');
    const button = document.getElementById('tm-suggest-force-terms');
    const setStatus = message => { if (status) status.textContent = message; };

    const texts = collectInputTexts(currentData);
    if (texts.length === 0) {
        if (!auto) {
            setStatus(isEnglish
                ? 'Choose a text column or enter text first.'
                : '先に、分析するテキストの列を選ぶか、テキストを入力してください。');
        }
        return;
    }

    let existing = parseTermList(textarea?.value);
    const source = currentInputSource();
    if (autoSuggestState.source !== source) {
        existing = existing.filter(term => !autoSuggestState.added.has(term));
        autoSuggestState.source = source;
        autoSuggestState.added = new Set();
        autoSuggestState.removed = new Set();
    }
    autoSuggestState.added.forEach(term => {
        if (!existing.includes(term)) autoSuggestState.removed.add(term);
    });
    if (!auto) autoSuggestState.removed.clear();

    if (button) button.disabled = true;
    try {
        await ensureLocalTokenizer();
        const suggestions = suggestForceTerms(texts, getTokenizer(), {
            exclude: [...existing, ...autoSuggestState.removed]
        });
        const terms = suggestions.map(item => item.term);
        if (textarea) {
            textarea.value = [...existing, ...terms].join('\n');
            textarea.rows = Math.min(8, Math.max(2, existing.length + terms.length));
        }
        terms.forEach(term => autoSuggestState.added.add(term));
        if (suggestions.length === 0) {
            if (!auto) {
                setStatus(isEnglish
                    ? 'No new candidates were found (terms must appear at least twice).'
                    : '新しい候補は見つかりませんでした（2回以上出てくる複合語が対象です）。');
            }
            return;
        }
        const list = suggestions.map(item => isEnglish ? `${item.term} (${item.count})` : `${item.term}（${item.count}回）`);
        setStatus(isEnglish
            ? `Added ${suggestions.length} suggested terms: ${list.join(', ')}`
            : `おすすめの${suggestions.length}語を追加しました：${list.join('、')}`);
    } catch (error) {
        console.error(error);
        setStatus(isEnglish
            ? 'Could not find candidates. Please try again.'
            : '候補を探せませんでした。もう一度お試しください。');
    } finally {
        if (button) button.disabled = false;
    }
}

function hasCategory(item) {
    return item.category != null && String(item.category).trim() !== '';
}

async function runTextMining(currentData, review, reuse = false) {
    const inputMode = document.querySelector('[data-tm-input-mode].active')?.dataset.tmInputMode || 'column';
    const useDirectInput = inputMode === 'direct';
    const textVar = document.getElementById('text-var')?.value;
    const categoryVar = useDirectInput ? '' : document.getElementById('category-var')?.value;
    const directDocuments = useDirectInput
        ? String(document.getElementById('tm-direct-text')?.value || '')
            .split(/\r\n|\r|\n/)
            .map(text => text.trim())
            .filter(Boolean)
        : [];

    if (!useDirectInput && !textVar) {
        alert('テキスト変数を選択してください');
        return;
    }
    if (useDirectInput && directDocuments.length === 0) {
        alert('分析するテキストを入力してください');
        return;
    }

    const button = document.getElementById('run-text-btn');
    const originalButtonHtml = button.innerHTML;
    if (button.disabled) return;
    button.disabled = true;
    if (!reuse && document.getElementById('tm-auto-suggest')?.checked) {
        await addSuggestedForceTerms(currentData, { auto: true });
    }
    if (!button.isConnected) return;
    const settings = readAnalysisSettings();
    if (!settings.pos.size) {
        button.disabled = false;
        alert(getLocale() === 'en' ? 'Select at least one part of speech.' : '集計する品詞を1つ以上選んでください。');
        document.querySelector('#tm-pos-filter input')?.focus();
        return;
    }
    review.setBusy(true);
    const updateStatus = message => {
        button.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${escapeHtml(message)}`;
    };
    const useMeCab = document.getElementById('tm-engine').value === 'mecab';
    const cancel = document.getElementById('tm-cancel');
    cancel.hidden = !useMeCab || reuse;
    const resultsArea = document.getElementById('analysis-results');
    resultsArea.querySelectorAll('.tm-network-canvas').forEach(el => el.__destroyNetwork?.());
    resultsArea.dataset.usedColumns = JSON.stringify(useDirectInput ? [] : [textVar, categoryVar].filter(Boolean));
    resultsArea.style.display = 'block';
    resultsArea.innerHTML = `
        <div class="tab-container" role="tablist" aria-label="テキストマイニング結果">
            <button type="button" class="tab-btn active" data-tab-target="tm-overall" role="tab" aria-selected="true">全体分析</button>
            <button type="button" class="tab-btn" id="tm-cat-tab-btn" data-tab-target="tm-category" role="tab" aria-selected="false" style="display:none;">カテゴリ別分析</button>
        </div>
        <div id="tm-overall" class="tab-content active" role="tabpanel">
            <div id="overall-results"></div>
        </div>
        <div id="tm-category" class="tab-content" role="tabpanel">
            <div id="category-results"></div>
        </div>
        <div class="kwic-overlay" id="kwic-overlay"></div>
        <aside class="kwic-panel" id="kwic-panel" aria-hidden="true" aria-label="文脈検索">
            <div class="kwic-header">
                <div class="kwic-title">文脈検索（KWIC）</div>
                <button type="button" class="kwic-close" id="kwic-close" aria-label="文脈検索を閉じる">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div id="kwic-content"></div>
        </aside>
    `;
    const overallContainer = resultsArea.querySelector('#overall-results');
    document.getElementById('kwic-close')?.addEventListener('click', closeKwicPanel);
    document.getElementById('kwic-overlay')?.addEventListener('click', closeKwicPanel);

    let renderCategorySections = null;
    resultsArea.querySelectorAll('.tab-btn').forEach(tabButton => {
        tabButton.addEventListener('click', () => {
            activateTab(tabButton.dataset.tabTarget, renderCategorySections);
        });
    });

    try {
        await ensureTextMiningLibraries(updateStatus);
        if (!overallContainer.isConnected) return;
        if (!useMeCab && !getTokenizer()) await initTokenizer(updateStatus);
        const tokenizerInfo = useMeCab
            ? {label: 'MeCab / IPADIC', hasMorphology: true}
            : getTokenizerInfo();

        const omit = !useDirectInput && omitNonresponse();
        if (!reuse) {
            const rawItems = useDirectInput
                ? directDocuments.map((text, index) => ({
                    text,
                    id: index,
                    category: null
                }))
                : (currentData || []).map((row, index) => ({
                    text: row[textVar] == null ? '' : String(row[textVar]).trim(),
                    id: index,
                    category: categoryVar && !(omit && responseLabel(row[categoryVar])) ? row[categoryVar] : null
                })).filter(item => item.text && !(omit && responseLabel(item.text)));
            if (rawItems.length === 0) throw new Error('有効なテキストデータがありません');

            updateStatus('テキストを解析中... 0%');
            const extractionOptions = {
                forceTerms: settings.forceTerms,
                stopWords: settings.stopWords,
                mergeCompounds: settings.mergeCompounds,
                pos: settings.pos
            };
            const extracted = useMeCab
                ? await analyzeWithMeCab(rawItems, extractionOptions, updateStatus, resultsArea)
                : await analyzeItemsInChunks(rawItems, getTokenizer(), extractionOptions, updateStatus);
            cancel.hidden = true;
            if (!extracted.length || !overallContainer.isConnected) return;
            review.use(extracted, settings);
        }
        if (reuse) review.refresh();
        const items = review.items();
        const posByWord = buildPartOfSpeechLookup(items);
        const globalMetrics = computeTermMetrics(items.map(item => item.terms));
        document.dispatchEvent(new CustomEvent('easystat:protect-user-terms', {
            detail: { terms: Object.keys(globalMetrics.termFreq) }
        }));

        updateStatus('全体分析を描画中...');
        const groupedCount = categoryVar ? items.filter(hasCategory).length : 0;
        const skipped = omit ? currentData.filter(row => responseLabel(row[textVar])).length : 0;
        const emptyCount = useDirectInput ? 0 : currentData.length - items.length - skipped;
        const counts = useDirectInput ? '' : bilingualHtml(
            `全${currentData.length}行のうち、記述あり${items.length}件、空欄${emptyCount}件${skipped ? `、無回答・未回答${skipped}件` : ''}。` +
                (categoryVar ? `群別集計は${groupedCount}件（群名なし${items.length - groupedCount}件を除外）。` : ''),
            `${items.length} responses, ${emptyCount} blanks${skipped ? `, ${skipped} nonresponses` : ''} in ${currentData.length} rows. ` +
                (categoryVar ? `Grouped analysis uses ${groupedCount} responses (${items.length - groupedCount} missing labels).` : '')
        );
        overallContainer.innerHTML = `
            <div class="tm-section-title">
                <h4>全体分析</h4>
                <span>N=${items.length}</span>
            </div>
            ${counts ? `<p id="tm-response-counts">${counts}</p>` : ''}
            ${review.applied()}
        `;
        await analyzeAndRender(items, overallContainer, 'overall', {
            settings,
            tokenizerInfo,
            posByWord,
            globalMetrics,
            updateStatus
        });

        if (!overallContainer.isConnected) return;
        if (categoryVar) {
            const categories = [...new Set(items
                .map(item => item.category)
                .filter(value => value != null && String(value).trim() !== ''))]
                .sort((a, b) => String(a).localeCompare(String(b), 'ja', { numeric: true }));
            const categoryTab = document.getElementById('tm-cat-tab-btn');
            categoryTab.style.display = categories.length > 0 ? '' : 'none';
            const categoryResults = document.getElementById('category-results');
            let categoryRenderPromise = null;

            renderCategorySections = () => {
                if (categoryRenderPromise) return categoryRenderPromise;
                categoryRenderPromise = (async () => {
                    const grouped = items.filter(hasCategory);
                    const groupedFrequency = computeTermMetrics(grouped.map(item => item.terms)).termFreq;
                    const categorySpecificity = computeCategorySpecificity(
                        grouped.map(item => ({ category: String(item.category), tokens: item.terms })),
                        { minDocumentFrequency: 1 }
                    );
                    const categoryNames = categories.map(category => String(category));
                    const groupSizes = Object.fromEntries(categoryNames.map(category => [
                        category,
                        grouped.filter(item => String(item.category) === category).length
                    ]));
                    const comparisonRows = buildGroupComparisonRows(
                        categorySpecificity,
                        categoryNames,
                        {
                            termFrequency: groupedFrequency,
                            groupSizes,
                            minFrequency: settings.minFrequency,
                            limit: 30
                        }
                    );
                    categoryResults.innerHTML = `
                        <div class="tm-category-method">
                            <strong>カテゴリ比較:</strong>
                            最初に全群を横断比較し、その下に群ごとの抽出語・特徴語・ワードクラウド・共起ネットワークを連続表示します。
                        </div>
                        ${renderGroupComparison(comparisonRows, categories, groupSizes, posByWord)}
                        ${categories.length > 1 ? renderNetworkPanel('group-network', settings, true) : ''}
                        <div class="tm-category-stack"></div>
                    `;
                    bindGroupComparison(
                        categoryResults.querySelector('.tm-group-comparison-panel'),
                        grouped
                    );
                    if (categories.length > 1) drawNetwork('group-network', grouped, settings, groupedFrequency, true);
                    const stack = categoryResults.querySelector('.tm-category-stack');

                    for (const [index, category] of categories.entries()) {
                        if (!stack.isConnected) return;
                        const categoryItems = grouped.filter(item => item.category === category);
                        const section = document.createElement('section');
                        section.className = 'tm-category-section';
                        section.id = `cat-results-${index}-${sanitizeId(category)}`;
                        section.innerHTML = `
                            <div class="tm-section-title">
                                <h4>${escapeHtml(category)}</h4>
                                <span>N=${categoryItems.length}</span>
                            </div>
                        `;
                        stack.appendChild(section);
                        await analyzeAndRender(categoryItems, section, `cat-${index}-${sanitizeId(category)}`, {
                            settings,
                            tokenizerInfo,
                            posByWord,
                            globalMetrics,
                            categoryName: String(category),
                            categorySpecificity: categorySpecificity[String(category)] || []
                        });
                    }
                })().catch(error => {
                    console.error(error);
                    categoryResults.innerHTML = `
                        <div class="error-message">カテゴリ別分析の描画中にエラーが発生しました: ${escapeHtml(error.message)}</div>
                    `;
                });
                return categoryRenderPromise;
            };

            categoryResults.innerHTML = `
                <div class="tm-method-note">
                    「${escapeHtml(categoryVar)}」の${categories.length}カテゴリを、タブを開いたときに連続表示します。
                </div>
            `;
        }
    } catch (error) {
        console.error(error);
        if (!button.isConnected) return;
        const message = document.createElement('p');
        message.setAttribute('role', 'alert');
        message.className = 'error-message';
        message.textContent = error.message;
        resultsArea.replaceChildren(message);
    } finally {
        cancel.hidden = true;
        review.setBusy(false);
        button.innerHTML = originalButtonHtml;
        button.disabled = false;
    }
}

export function render(container, currentData, characteristics) {
    autoSuggestState.source = null;
    autoSuggestState.added.clear();
    autoSuggestState.removed.clear();
    const data = Array.isArray(currentData) ? currentData : [];
    const safeCharacteristics = characteristics || {
        numericColumns: [],
        categoricalColumns: [],
        textColumns: []
    };
    const {
        numericColumns = [],
        categoricalColumns = [],
        textColumns = []
    } = safeCharacteristics;
    const numericSet = new Set(numericColumns);
    const availableTextColumns = [
        ...textColumns,
        ...categoricalColumns.filter(column => !numericSet.has(column) && !textColumns.includes(column))
    ];
    const hasColumnInput = data.length > 0 && availableTextColumns.length > 0;
    const initialInputMode = hasColumnInput ? 'column' : 'direct';

    container.innerHTML = `
        <div class="text-mining-container">
            <div class="analysis-title">
                <h3>テキストマイニング</h3>
                <p>感想などの文章から、よく使われる言葉や、一緒に出てくる言葉を探します。</p>
            </div>

            <div class="collapsible-section info-sections" style="margin-bottom:2rem;">
                <div class="collapsible-header collapsed" onclick="this.classList.toggle('collapsed'); this.nextElementSibling.classList.toggle('collapsed');">
                    <h3><i class="fas fa-info-circle"></i> 分析の概要・方法</h3>
                    <i class="fas fa-chevron-down toggle-icon"></i>
                </div>
                <div class="collapsible-content collapsed">
                    <div class="note">
                        <strong><i class="fas fa-lightbulb"></i> KH Coder型の探索手順</strong>
                        <p>頻度や特徴度で注目語を見つけ、KWICで原文を確認し、共起ネットワークで語同士の文脈を探索します。</p>
                        <p>${bilingualHtml(
                            '高速解析では語の形から品詞を推定します。MeCabでは辞書を使い、活用した語を基本形にまとめて品詞を調べます。',
                            'Fast analysis estimates parts of speech from word forms. MeCab uses a dictionary to group inflections by base form and identify parts of speech.'
                        )}</p>
                    </div>
                    <h4>集計単位と指標</h4>
                    <ul>
                        <li><strong>TF / DF:</strong> 語の出現回数と、その語を含む文書数です。</li>
                        <li><strong>TF-IDF:</strong> 文書長で調整した語頻度と、全体での珍しさを組み合わせます。</li>
                        <li><strong>カテゴリ特徴度:</strong> 文書出現率の調整済み標準化残差を用い、q値を多重比較補正します。</li>
                        <li><strong>共起:</strong> 文または文書に一緒に現れた語のJaccard係数を使います。</li>
                    </ul>
                </div>
            </div>

            <section class="tm-settings-panel">
                <div class="tm-input-toolbar">
                    <span>入力方法</span>
                    <div class="tm-segmented-control" role="group" aria-label="テキストの入力方法">
                        <button type="button" id="tm-input-column" data-tm-input-mode="column"
                            ${hasColumnInput ? '' : 'disabled'}
                            aria-pressed="${initialInputMode === 'column'}">
                            <i class="fas fa-columns"></i> データ列
                        </button>
                        <button type="button" id="tm-input-direct" data-tm-input-mode="direct"
                            aria-pressed="${initialInputMode === 'direct'}">
                            <i class="fas fa-align-left"></i> 直接入力
                        </button>
                    </div>
                </div>

                <div id="tm-column-input-panel" class="tm-input-panel">
                    <div class="grid-2-cols tm-variable-grid">
                        <div id="text-var-container"></div>
                        <div id="category-var-container"></div>
                        <div id="tm-nonresponse" hidden>
                            <label class="nonresponse-option"><input type="checkbox" id="tm-include-nonresponse">
                            ${bilingualHtml('「無回答」「未回答」も記述・群名として含める', 'Include “無回答” and “未回答” as text or groups')}</label>
                        </div>
                    </div>
                </div>

                <div id="tm-direct-input-panel" class="tm-input-panel" hidden>
                    <label for="tm-direct-text">
                        <span><i class="fas fa-font"></i> 分析するテキスト</span>
                        <small>1行を1文書として集計</small>
                    </label>
                    <textarea id="tm-direct-text" rows="9"
                        placeholder="授業が分かりやすかった&#10;データ分析の実習が楽しかった&#10;グラフから傾向を発見できた"></textarea>
                    <div id="tm-direct-text-status" class="tm-input-status" role="status" aria-live="polite">0文書・0文字</div>
                </div>

                <label class="tm-engine-select">
                    <span>日本語の解析方法</span>
                    <select id="tm-engine">
                        <option value="fast">高速分かち書き</option>
                        <option value="mecab">MeCabで基本形と品詞を調べる（初回約14 MB）</option>
                    </select>
                </label>
                <details class="tm-advanced-settings">
                    <summary><i class="fas fa-sliders-h"></i> 抽出・共起の詳細設定</summary>
                    <fieldset id="tm-pos-filter">
                        <legend>集計する品詞</legend>
                        ${POS_ORDER.map(pos => `<label><input type="checkbox" value="${pos}" checked> ${POS_STYLES[pos].label}</label>`).join('')}
                    </fieldset>
                    <div class="tm-settings-grid">
                        <label>
                            <span>最小出現数</span>
                            <input type="number" id="tm-min-frequency" value="2" min="1" max="1000">
                        </label>
                        <label>
                            <span>共起の単位</span>
                            <select id="tm-cooccurrence-unit">
                                <option value="sentence" selected>文</option>
                                <option value="document">文書（1行）</option>
                            </select>
                        </label>
                        <label>
                            <span>共起の最小DF（文・文書数）</span>
                            <input type="number" id="tm-min-df" value="1" min="1" max="100000">
                        </label>
                        <label>
                            <span>ネットワークの語数</span>
                            <input type="number" id="tm-network-term-limit" value="35" min="10" max="80">
                        </label>
                        <label>
                            <span>上位の線の数（同点を含む）</span>
                            <input type="number" id="tm-network-edge-limit" value="60" min="1" max="200">
                        </label>
                        <label>
                            <span>線の絞り込み</span>
                            <select id="tm-network-filter-mode">
                                <option value="top" selected>Jaccard係数が強い順</option>
                                <option value="threshold">Jaccard係数の下限を指定</option>
                            </select>
                        </label>
                        <label id="tm-jaccard-threshold-setting" hidden>
                            <span>最小Jaccard係数</span>
                            <input type="number" id="tm-min-jaccard" value="0.20" min="0" max="1" step="0.05">
                        </label>
                        <label>
                            <span>最小共起回数</span>
                            <input type="number" id="tm-min-cooccurrence" value="1" min="1" max="100">
                        </label>
                        <label class="tm-wide-setting tm-check-setting" id="tm-standardize-setting" hidden>
                            <input type="checkbox" id="tm-standardize" checked>
                            <span>語とカテゴリの図で、群ごとの係数の平均をそろえる</span>
                        </label>
                        <label class="tm-wide-setting">
                            <span>除外語（改行・読点区切り）</span>
                            <textarea id="tm-stop-words" rows="2" placeholder="例：今回、回答"></textarea>
                        </label>
                        <label class="tm-wide-setting">
                            <span>強制抽出語（改行・読点区切り）</span>
                            <textarea id="tm-force-terms" rows="2" placeholder="例：データサイエンス、生成AI"></textarea>
                        </label>
                        <div class="tm-wide-setting tm-suggest-setting">
                            <button type="button" id="tm-suggest-force-terms" class="btn-demo tm-suggest-btn">
                                <i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i> おすすめの強制抽出語を取り込む
                            </button>
                            <p class="tm-setting-note">テキストの中で何度も出てくる複合語（例：文化祭、デジタル教材）を探して、強制抽出語の欄に追加します。追加した語は自由に消せます。</p>
                            <label class="tm-check-setting">
                                <input type="checkbox" id="tm-auto-suggest" checked>
                                <span>分析を実行するときに、おすすめの強制抽出語を自動で追加する</span>
                            </label>
                            <p id="tm-suggest-status" class="tm-suggest-status" role="status" aria-live="polite"></p>
                        </div>
                        <label class="tm-wide-setting tm-check-setting">
                            <input type="checkbox" id="tm-merge-compounds" checked>
                            <span>学校でよく使う複合語を1語として数える（文化祭・部活動・生徒会・卒業式など）</span>
                        </label>
                    </div>
                </details>

                <div id="run-text-btn-container"></div>
                <button type="button" id="tm-cancel" class="btn-demo" hidden>読み込みを中止</button>
                <details id="tm-review" hidden>
                    <summary></summary>
                    <fieldset></fieldset>
                </details>
            </section>

            <div id="tm-data-overview" class="info-sections" style="margin-bottom:2rem;"></div>
            <div id="analysis-results" style="display:none;"></div>
        </div>
    `;

    if (data.length > 0) {
        renderDataOverview('#tm-data-overview', data, safeCharacteristics, {
            initiallyCollapsed: true
        });
    }
    createVariableSelector('text-var-container', availableTextColumns, 'text-var', {
        label: '<i class="fas fa-font"></i> 分析するテキスト変数（必須）:',
        multiple: false
    });
    createVariableSelector('category-var-container', categoricalColumns, 'category-var', {
        label: '<i class="fas fa-layer-group"></i> カテゴリ変数（任意・比較用）:',
        multiple: false,
        placeholder: '選択なし（全体分析のみ）'
    });
    const reviewPanel = document.getElementById('tm-review');
    const review = createTermReview(reviewPanel, forcedTerm => {
        if (forcedTerm) {
            const field = document.getElementById('tm-force-terms');
            field.value = [...parseTermList(field.value), forcedTerm].join('\n');
        }
        runTextMining(data, review, !forcedTerm);
        reviewPanel.querySelector('summary').focus({ preventScroll: true });
    });
    createAnalysisButton(
        'run-text-btn-container',
        '分析を実行',
        () => runTextMining(data, review),
        { id: 'run-text-btn' }
    );

    const columnInputPanel = document.getElementById('tm-column-input-panel');
    const directInputPanel = document.getElementById('tm-direct-input-panel');
    const dataOverview = document.getElementById('tm-data-overview');
    const results = document.getElementById('analysis-results');
    const directInput = document.getElementById('tm-direct-text');
    const directStatus = document.getElementById('tm-direct-text-status');
    const inputModeButtons = [...document.querySelectorAll('[data-tm-input-mode]')];
    const resetMining = () => {
        review.reset();
        results.__stopMining?.();
        results.querySelectorAll('.tm-network-canvas').forEach(el => el.__destroyNetwork?.());
        if (!results.childElementCount) return;
        results.replaceChildren();
        delete results.dataset.usedColumns;
        results.style.display = 'none';
        results.dispatchEvent(new CustomEvent('easystat:discard-result', { bubbles: true }));
    };
    document.getElementById('tm-cancel').onclick = resetMining;
    const markerOption = document.getElementById('tm-include-nonresponse');
    const selectors = [...container.querySelectorAll('#text-var,#category-var')];
    const refreshMarkers = () => {
        markerOption.checked = false;
        const names = selectors.map(select => select.value).filter(Boolean);
        document.getElementById('tm-nonresponse').hidden = !(currentData || []).some(row =>
            names.some(name => responseLabel(row[name])));
    };
    refreshMarkers();
    markerOption.addEventListener('change', resetMining);
    selectors.forEach(select => select.addEventListener('change', () => {
        resetMining();
        refreshMarkers();
    }));
    directInput.addEventListener('input', resetMining);
    container.querySelectorAll('#tm-stop-words, #tm-force-terms, #tm-pos-filter input, #tm-merge-compounds, #tm-auto-suggest')
        .forEach(control => control.addEventListener('input', resetMining));

    const updateDirectStatus = () => {
        const documents = String(directInput?.value || '')
            .split(/\r\n|\r|\n/)
            .map(text => text.trim())
            .filter(Boolean);
        const characterCount = documents.reduce((sum, text) => sum + text.length, 0);
        directStatus.textContent = `${documents.length.toLocaleString()}文書・${characterCount.toLocaleString()}文字`;
    };

    const setInputMode = mode => {
        if (mode === 'column' && !hasColumnInput) return;
        inputModeButtons.forEach(button => {
            const isActive = button.dataset.tmInputMode === mode;
            button.classList.toggle('active', isActive);
            button.setAttribute('aria-pressed', String(isActive));
        });
        columnInputPanel.hidden = mode !== 'column';
        directInputPanel.hidden = mode !== 'direct';
        dataOverview.hidden = mode !== 'column' || data.length === 0;
        resetMining();
        if (mode === 'direct') directInput.focus();
    };

    inputModeButtons.forEach(button => {
        button.addEventListener('click', () => setInputMode(button.dataset.tmInputMode));
    });
    directInput?.addEventListener('input', updateDirectStatus);
    document.getElementById('tm-engine').addEventListener('change', event => {
        // 辞書を使う場合、別の解析器による複合語候補を自動で混ぜない。
        const fast = event.target.value === 'fast';
        for (const id of ['tm-auto-suggest', 'tm-merge-compounds']) {
            document.getElementById(id).checked = fast;
        }
        if (!fast) {
            const field = document.getElementById('tm-force-terms');
            field.value = parseTermList(field.value).filter(term => !autoSuggestState.added.has(term)).join('、');
            autoSuggestState.added.clear();
            document.getElementById('tm-suggest-status').textContent = '';
        }
        resetMining();
    });
    document.getElementById('tm-suggest-force-terms')
        ?.addEventListener('click', () => {
            resetMining();
            addSuggestedForceTerms(data);
        });
    const networkFilterMode = document.getElementById('tm-network-filter-mode');
    const jaccardThresholdSetting = document.getElementById('tm-jaccard-threshold-setting');
    const updateNetworkFilterSettings = () => {
        const threshold = networkFilterMode.value === 'threshold';
        jaccardThresholdSetting.hidden = !threshold;
        document.getElementById('tm-network-edge-limit').closest('label').hidden = threshold;
        document.getElementById('tm-standardize-setting').hidden = directInputPanel.hidden === false
            || !document.getElementById('category-var')?.value;
    };
    document.getElementById('category-var')?.addEventListener('change', updateNetworkFilterSettings);
    inputModeButtons.forEach(button => button.addEventListener('click', updateNetworkFilterSettings));
    networkFilterMode?.addEventListener('change', updateNetworkFilterSettings);
    updateDirectStatus();
    setInputMode(initialInputMode);
    updateNetworkFilterSettings();
}
