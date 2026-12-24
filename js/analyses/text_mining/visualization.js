/**
 * @fileoverview テキストマイニングの可視化
 * ワードクラウドとKH Coder準拠のJaccard共起ネットワークを描画する。
 */

import { buildCooccurrenceEdges, buildCategoryNetwork, resolveCanvasExportFrame } from './helpers.js';
import { escapeHtml } from '../../utils.js';
import { layoutNetwork } from './network_layout.js';
import { bilingualHtml, getLocale, translateText } from '../../i18n.js';

export const POS_STYLES = {
    noun: { label: '名詞', color: '#2563eb' },
    proper_noun: { label: '固有名詞', color: '#4338ca' },
    verbal_noun: { label: 'サ変名詞', color: '#0d9488' },
    adjectival_noun: { label: '形容動詞', color: '#ea580c' },
    verb: { label: '動詞', color: '#0f766e' },
    adjective: { label: '形容詞', color: '#c2410c' },
    adverb: { label: '副詞', color: '#7c3aed' },
    adnominal: { label: '連体詞', color: '#be123c' },
    interjection: { label: '感動詞', color: '#047857' },
    alnum: { label: '英数字・略語', color: '#b45309' },
    other: { label: 'その他', color: '#475569' }
};

const COMMUNITY_COLORS = [
    '#83c9bb', '#fff49a', '#bdb9dd', '#fb9180', '#8fc0df', '#ffc178',
    '#bbde85', '#f5c9e1', '#d2d2d2', '#cea1ce', '#cbeac2', '#ffe37d'
];
const DEGREE_COLORS = ['#ffe299', '#e4eb99', '#b9e4a2', '#83d3ad', '#53b9ac'];

export function createNetworkTooltip(lines) {
    const tooltip = document.createElement('div');
    tooltip.className = 'tm-network-tooltip';
    tooltip.setAttribute('role', 'tooltip');

    lines.forEach((line, index) => {
        const row = document.createElement('div');
        if (index === 0) row.className = 'tm-network-tooltip-title';
        row.textContent = String(line);
        tooltip.appendChild(row);
    });

    return tooltip;
}

function normalizeWordWeights(wordCounts, limit = 55) {
    const cleaned = (Array.isArray(wordCounts) ? wordCounts : [])
        .map(([word, weight]) => [String(word), Number(weight)])
        .filter(([word, weight]) => word.length > 0 && Number.isFinite(weight) && weight > 0)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))
        .slice(0, limit);

    if (cleaned.length === 0) return [];

    const weights = cleaned.map(([, weight]) => weight);
    const minWeight = Math.min(...weights);
    const maxWeight = Math.max(...weights);
    const minFont = 15;
    const maxFont = cleaned.length <= 8 ? 58 : 48;

    return cleaned.map(([word, weight]) => {
        const ratio = maxWeight === minWeight ? 0.65 : (weight - minWeight) / (maxWeight - minWeight);
        return [word, minFont + Math.sqrt(ratio) * (maxFont - minFont)];
    });
}

function drawCanvasMessage(canvas, message, scale, width, height) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width * scale, height * scale);
    ctx.fillStyle = '#64748b';
    ctx.font = `${14 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, (width * scale) / 2, (height * scale) / 2);
}

function renderWordCloudLegend(canvas, posByWord, words, metricLabel) {
    const legend = document.getElementById(`${canvas.id}-legend`);
    if (!legend) return;

    const usedPos = [...new Set(words.map(([word]) => posByWord?.[word] || 'other'))]
        .filter(pos => POS_STYLES[pos]);
    const items = usedPos.map(pos => POS_STYLES[pos]);
    canvas.dataset.legendMetric = metricLabel;
    canvas.dataset.legendItems = JSON.stringify(items);

    legend.innerHTML = `
        <div class="tm-visual-legend">
            <div><strong>大きさ:</strong> ${metricLabel}</div>
            <div class="tm-legend-items">
                ${items.map(item => `
                    <span><i style="background:${item.color};"></i>${item.label}</span>
                `).join('')}
            </div>
        </div>
    `;
}

/**
 * 品詞に意味を持たせたワードクラウドを描画する。
 * @param {string} canvasId
 * @param {Array<[string, number]>} wordCounts
 * @param {Function} onClick
 * @param {{posByWord?: Object<string, string>, metricLabel?: string, limit?: number}} [options]
 */
export function displayWordCloud(canvasId, wordCounts, onClick, options = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return Promise.resolve();

    const scale = 2;
    const weightedWords = normalizeWordWeights(wordCounts, options.limit || 55);
    const metricLabel = options.metricLabel || '値が大きい語ほど大きく表示';
    const trackRender = promise => {
        const tracked = Promise.resolve(promise);
        canvas.__easyStatRenderPromise = tracked;
        return tracked;
    };
    const renderAtSize = (dimensions = null) => {
        const parent = canvas.parentElement;
        const parentStyle = parent ? window.getComputedStyle(parent) : null;
        const parentPadding = parentStyle
            ? (Number.parseFloat(parentStyle.paddingLeft) || 0)
                + (Number.parseFloat(parentStyle.paddingRight) || 0)
            : 0;
        const parentWidth = parent
            ? Math.max(
                1,
                (parent.clientWidth || parent.getBoundingClientRect().width) - parentPadding
            )
            : 720;
        const width = Math.max(280, Math.round(dimensions?.width || parentWidth));
        const defaultHeight = width < 520 ? 330 : 390;
        const height = Math.max(240, Math.round(dimensions?.height || defaultHeight));

        // CSS layout can produce a sub-pixel bounding box, so keep one backing
        // pixel of headroom to guarantee at least 2x output on every browser.
        canvas.width = width * scale + 1;
        canvas.height = height * scale + 1;
        canvas.style.width = `${width}px`;
        canvas.style.maxWidth = '100%';
        canvas.style.height = `${height}px`;
        canvas.style.marginLeft = 'auto';
        canvas.style.marginRight = 'auto';
        renderWordCloudLegend(canvas, options.posByWord || {}, weightedWords, metricLabel);

        if (weightedWords.length === 0) {
            drawCanvasMessage(canvas, '表示できる単語がありません', scale, width, height);
            return trackRender(Promise.resolve());
        }

        return trackRender(new Promise((resolve, reject) => {
            let settled = false;
            const cleanup = () => {
                window.clearTimeout(timeoutId);
                canvas.removeEventListener('wordcloudstop', finish);
                canvas.removeEventListener('wordcloudabort', finish);
            };
            const finish = () => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve();
            };
            const timeoutId = window.setTimeout(finish, 5000);
            canvas.addEventListener('wordcloudstop', finish);
            canvas.addEventListener('wordcloudabort', finish);

            try {
                WordCloud(canvas, {
                    list: weightedWords,
                    gridSize: Math.round(10 * scale),
                    weightFactor: size => size * scale,
                    minSize: 11 * scale,
                    fontFamily: '"Helvetica Neue", "Yu Gothic", sans-serif',
                    color: word => {
                        const pos = options.posByWord?.[String(word)] || 'other';
                        return POS_STYLES[pos]?.color || POS_STYLES.other.color;
                    },
                    backgroundColor: '#f8fafc',
                    rotateRatio: 0,
                    shrinkToFit: true,
                    drawOutOfBound: false,
                    click: item => {
                        if (item?.[0] && typeof onClick === 'function') onClick(item[0]);
                    },
                    hover: window.drawBox ? window.drawBox : undefined
                });
            } catch (error) {
                settled = true;
                cleanup();
                reject(error);
            }
        }));
    };

    canvas.__easyStatResizeFigure = dimensions => {
        return renderAtSize(dimensions);
    };
    return renderAtSize();
}

/**
 * Clauset–Newman–Moore 法。各段階で重み付きモジュラリティの増分が最大の隣接群を併合する。
 * @param {string[]} nodeIds
 * @param {Array<{from: string, to: string, weight: number}>} edges
 * @returns {Object<string, number>}
 */
export function detectCommunities(nodeIds, edges) {
    const nodes = [...new Set(nodeIds)];
    const index = new Map(nodes.map((node, i) => [node, i]));
    const links = nodes.map(() => new Float64Array(nodes.length));
    const degree = new Float64Array(nodes.length);
    let twiceWeight = 0;
    for (const {from, to, weight} of edges) {
        const i = index.get(from), j = index.get(to);
        if (i == null || j == null || i === j || !(weight > 0)) continue;
        links[i][j] += weight;
        links[j][i] += weight;
        degree[i] += weight;
        degree[j] += weight;
        twiceWeight += 2 * weight;
    }

    const active = new Set(index.values());
    let membership = [...active], best = membership;
    let score = 0, peak = 0;
    while (active.size > 1) {
        let a, b, gain = -Infinity;
        for (const i of active) {
            for (const j of active) {
                if (i >= j || !links[i][j]) continue;
                const delta = links[i][j] - degree[i] * degree[j] / twiceWeight;
                if (delta > gain) {
                    a = i;
                    b = j;
                    gain = delta;
                }
            }
        }
        if (a == null) break;
        active.delete(b);
        degree[a] += degree[b];
        for (const i of active) {
            if (i !== a) links[i][a] = links[a][i] += links[b][i];
        }
        membership = membership.map(id => id === b ? a : id);
        score += 2 * gain / twiceWeight;
        if (score > peak + 1e-12) {
            peak = score;
            best = membership;
        }
    }
    return Object.fromEntries(nodes.map((node, i) => [node, best[i]]));
}

function computeBetweenness(nodes, edges) {
    const adjacency = Object.fromEntries(nodes.map(node => [node, []]));
    edges.forEach(edge => {
        adjacency[edge.from]?.push(edge.to);
        adjacency[edge.to]?.push(edge.from);
    });
    const centrality = Object.fromEntries(nodes.map(node => [node, 0]));

    nodes.forEach(source => {
        const stack = [];
        const predecessors = Object.fromEntries(nodes.map(node => [node, []]));
        const paths = Object.fromEntries(nodes.map(node => [node, 0]));
        const distance = Object.fromEntries(nodes.map(node => [node, -1]));
        paths[source] = 1;
        distance[source] = 0;
        const queue = [source];

        while (queue.length > 0) {
            const node = queue.shift();
            stack.push(node);
            adjacency[node].forEach(neighbor => {
                if (distance[neighbor] < 0) {
                    queue.push(neighbor);
                    distance[neighbor] = distance[node] + 1;
                }
                if (distance[neighbor] === distance[node] + 1) {
                    paths[neighbor] += paths[node];
                    predecessors[neighbor].push(node);
                }
            });
        }

        const dependency = Object.fromEntries(nodes.map(node => [node, 0]));
        while (stack.length > 0) {
            const node = stack.pop();
            predecessors[node].forEach(predecessor => {
                if (paths[node] > 0) {
                    dependency[predecessor] += (paths[predecessor] / paths[node]) * (1 + dependency[node]);
                }
            });
            if (node !== source) centrality[node] += dependency[node];
        }
    });

    const normalizer = nodes.length > 2 ? (nodes.length - 1) * (nodes.length - 2) : 1;
    nodes.forEach(node => {
        centrality[node] = centrality[node] / normalizer;
    });
    return centrality;
}

function groupCommunities(nodes, communityByNode, termFreq) {
    const groups = {};
    nodes.forEach(node => {
        const id = communityByNode[node];
        if (!groups[id]) groups[id] = [];
        groups[id].push(node);
    });

    return Object.entries(groups)
        .sort(([, wordsA], [, wordsB]) => {
            const frequencyA = wordsA.reduce((sum, word) => sum + (termFreq[word] || 0), 0);
            const frequencyB = wordsB.reduce((sum, word) => sum + (termFreq[word] || 0), 0);
            return wordsB.length - wordsA.length || frequencyB - frequencyA;
        })
        .map(([id, words], index) => ({
            id: Number(id),
            label: `コミュニティ${index + 1}`,
            color: words.length === 1 ? '#ffffff' : COMMUNITY_COLORS[index] || '#ffffff',
            border: words.length === 1 ? '#202020' : COMMUNITY_COLORS[index] ? '#63696e' : '#1464ad',
            words: words.slice()
                .sort((a, b) => (termFreq[b] || 0) - (termFreq[a] || 0) || a.localeCompare(b, 'ja'))
        }));
}

function groupName(group, english) {
    if (group.degree) return english ? `${group.degree} groups` : `${group.degree}群`;
    return english ? translateText(group.label, 'en') : group.label;
}

function describeNetwork(d, english) {
    const unit = d.unitLabel === '文書' ? 'documents' : 'sentences';
    const metric = d.standardized ? (english ? 'Adjusted Jaccard' : '調整後の係数') : 'Jaccard';
    const filter = d.filterMode === 'threshold'
        ? `${metric} ≥ ${d.threshold.toFixed(2)}`
        : (english ? `Top ${d.maxEdges} including ties` : `上位${d.maxEdges}本（同点を含む）`);
    const colors = d.twoMode
        ? (english ? 'Squares are categories. Circle color shows the number of linked categories.'
            : '四角はカテゴリ。円の色はつながったカテゴリの数です。')
        : (english ? 'Colors mark communities. Solid lines connect terms within a community, dashed lines across communities.'
            : '色は語群を表します。同じ語群の中は実線、異なる語群の間は破線です。');
    const note = d.extraGroups
        ? (english ? ' Blue outlines mark additional communities.' : '青枠の白い円は13番目以降の語群です。') : '';
    const stats = `N = ${d.nodeCount}    E = ${d.edgeCount}    D = ${d.density.toFixed(3)}`;
    return english
        ? `${colors}${note} Circle area shows frequency. Thicker lines mean a larger coefficient. ${unit}, ≥ ${d.minCooccurrence} shared. ${filter}. ${stats}    Min. ${metric} = ${d.minimum.toFixed(3)}`
        : `${colors}${note} 出現回数が多いほど円が大きく、係数が高いほど線が太くなります。${d.unitLabel}単位・共起${d.minCooccurrence}回以上・${filter}。 ${stats}    最小${metric} = ${d.minimum.toFixed(3)}`;
}

function renderNetworkLegend(containerId, groups, diagnostics) {
    const legend = document.getElementById(`${containerId}-legend`);
    if (!legend) return;
    const render = english => `
        <div class="tm-visual-legend">
            <strong>${english ? 'Meaning of the colors' : '色分けの意味'}</strong>
            ${describeNetwork(diagnostics, english)}
            <div class="tm-community-list">
                ${groups.map(group => `
                    <div>
                        <i style="background:${group.color};border:1px solid ${group.border};"></i>
                        <span><strong>${groupName(group, english)}</strong> ${escapeHtml(group.words.join(english ? ', ' : '、'))}</span>
                    </div>
                `).join('')}
            </div>
        </div>`;
    legend.innerHTML = groups.length ? bilingualHtml(render(false), render(true)) : bilingualHtml(
        '条件に合う線がありません。最小出現数や係数の下限を下げてください。',
        'No edges match. Lower the minimum frequency or coefficient.'
    );
}

function renderEdgeTable(container, edges, categories, diagnostics) {
    const panel = container.closest('.tm-network-panel');
    if (!panel) return;
    const details = document.createElement('details');
    details.className = 'tm-edge-details';
    const summary = document.createElement('summary');
    summary.textContent = '線の内訳と計算方法';
    details.appendChild(summary);
    panel.appendChild(details);
    // 密な図では数千行になり得るため、表は開いたときだけ作る。
    details.addEventListener('toggle', () => {
        if (!details.open || details.children.length > 1) return;
        const {twoMode, standardized} = diagnostics;
        details.insertAdjacentHTML('beforeend', `
            <p>${bilingualHtml(
                'Jaccard係数は、両方が現れた数を、少なくとも一方が現れた数で割った値です。同じ文や文書での繰り返しは1回です。',
                'Jaccard divides shared units by units containing either item. Repetitions in a unit count once.'
            )}</p>
            <p>${bilingualHtml(
                'Nは図の点の数、Eは線の数です。密度Dは、線の数をすべての点の組み合わせの数（N×(N−1)÷2）で割った値です。',
                'N counts nodes and E counts edges. Density D divides E by the number of all pairs of nodes, N × (N − 1) / 2.'
            )}</p>
            ${standardized ? bilingualHtml(
                '調整後の係数は、カテゴリごとの平均を引いて元の係数の範囲に戻した値です。線の選択と太さに使います。',
                'Adjusted scores subtract each category mean and rescale to the original range. They determine edge selection and width.'
            ) : ''}
            <div class="tm-table-scroll"><table class="data-table tm-edge-table">
                <thead><tr><th>語</th><th>${twoMode ? 'カテゴリ' : '相手の語'}</th>
                    <th>両方</th><th>少なくとも一方</th><th>Jaccard</th>${standardized ? '<th>調整後</th>' : ''}</tr></thead>
                <tbody data-i18n-ignore>${edges.map(e => `<tr>
                    <td>${escapeHtml(e.from)}</td><td>${escapeHtml(categories.get(e.to) ?? e.to)}</td>
                    <td>${e.intersection}</td><td>${e.fromCount + e.toCount - e.intersection}</td>
                    <td>${(e.jaccard ?? e.weight).toFixed(3)}</td>
                    ${standardized ? `<td>${e.weight.toFixed(3)}</td>` : ''}
                </tr>`).join('')}</tbody></table></div>`);
    });
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
    let line = '';
    let cursorY = y;
    for (const char of text) {
        const candidate = line + char;
        if (line && ctx.measureText(candidate).width > maxWidth) {
            ctx.fillText(line, x, cursorY);
            line = char;
            cursorY += lineHeight;
        } else {
            line = candidate;
        }
    }
    if (line) ctx.fillText(line, x, cursorY);
    return cursorY + lineHeight;
}

function fitCanvasText(ctx, text, maxWidth) {
    const value = String(text || '');
    if (ctx.measureText(value).width <= maxWidth) return value;
    let fitted = value;
    while (fitted.length > 1 && ctx.measureText(`${fitted}…`).width > maxWidth) {
        fitted = fitted.slice(0, -1);
    }
    return `${fitted}…`;
}

function downloadNetworkImage(containerId, groups, diagnostics) {
    const container = document.getElementById(containerId);
    const sourceCanvas = container?.querySelector('canvas');
    if (!sourceCanvas) {
        alert('画像の取得に失敗しました。');
        return;
    }

    const scale = Math.max(1, sourceCanvas.width / Math.max(sourceCanvas.getBoundingClientRect().width, 1));
    const padding = 28 * scale;
    const rowHeight = 34 * scale;
    const visualTitle = container.dataset.visualTitle || sourceCanvas.dataset.visualTitle || '';
    const titleHeight = visualTitle ? Math.round(72 * scale) : 0;
    const showLegend = container.dataset.visualLegendVisible !== 'false';
    const english = getLocale() === 'en';
    const description = describeNetwork(diagnostics, english);
    const legendColumns = Math.max(1, Math.min(3, groups.length, Math.floor(sourceCanvas.width / (scale * 286))));
    const legendRows = Math.ceil(groups.length / legendColumns);
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = `${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
    const descriptionHeight = wrapCanvasText(measure, description, 0, 0,
        sourceCanvas.width - padding * 2, 22 * scale);
    const legendHeight = showLegend
        ? Math.ceil(2 * padding + 40 * scale + descriptionHeight + legendRows * rowHeight)
        : 0;
    const exportFrame = resolveCanvasExportFrame(
        sourceCanvas.width,
        sourceCanvas.height,
        titleHeight,
        legendHeight,
        sourceCanvas.dataset.visualAspectRatio
            || container.dataset.visualAspectRatio
            || 'auto'
    );
    const output = document.createElement('canvas');
    output.width = exportFrame.width;
    output.height = exportFrame.height;
    const ctx = output.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, output.width, output.height);

    if (titleHeight > 0) {
        let titleFontSize = 22 * scale;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1f2937';
        ctx.font = `bold ${titleFontSize}px "Helvetica Neue", "Yu Gothic", sans-serif`;
        while (titleFontSize > 12 * scale
            && ctx.measureText(visualTitle).width > output.width - 48 * scale) {
            titleFontSize -= scale;
            ctx.font = `bold ${titleFontSize}px "Helvetica Neue", "Yu Gothic", sans-serif`;
        }
        ctx.fillText(
            visualTitle,
            output.width / 2,
            exportFrame.stackY + titleHeight / 2
        );
        ctx.textAlign = 'left';
    }

    ctx.drawImage(sourceCanvas, exportFrame.contentX, exportFrame.contentY);

    if (legendHeight > 0) {
        const top = exportFrame.legendY;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, top, output.width, legendHeight);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = scale;
        ctx.beginPath();
        ctx.moveTo(0, top);
        ctx.lineTo(output.width, top);
        ctx.stroke();

        ctx.textBaseline = 'top';
        ctx.fillStyle = '#334155';
        ctx.font = `bold ${18 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
        ctx.fillText(
            english ? 'How to read the co-occurrence network' : '共起ネットワークの読み方',
            padding,
            top + padding,
            output.width - 2 * padding
        );
        ctx.fillStyle = '#475569';
        ctx.font = `${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
        const cursorY = wrapCanvasText(
            ctx,
            description,
            padding,
            top + padding + 30 * scale,
            output.width - padding * 2,
            22 * scale
        ) + 10 * scale;
        const columnWidth = (output.width - padding * 2) / legendColumns;

        groups.forEach((group, index) => {
            const column = index % legendColumns;
            const row = Math.floor(index / legendColumns);
            const itemX = padding + column * columnWidth;
            const itemY = cursorY + row * rowHeight;
            ctx.fillStyle = group.color;
            ctx.beginPath();
            ctx.arc(itemX + 7 * scale, itemY + 8 * scale, 7 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = group.border;
            ctx.stroke();
            ctx.fillStyle = '#334155';
            ctx.font = `bold ${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            const groupLabel = groupName(group, english);
            const label = `${groupLabel}:`;
            const textX = itemX + 22 * scale;
            ctx.fillText(label, textX, itemY);
            const labelWidth = ctx.measureText(`${label} `).width;
            ctx.font = `${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            ctx.fillStyle = '#475569';
            const words = group.words.slice(0, 12).join(english ? ', ' : '、');
            ctx.fillText(
                fitCanvasText(
                    ctx,
                    words,
                    Math.max(20 * scale, columnWidth - 28 * scale - labelWidth)
                ),
                textX + labelWidth,
                itemY
            );
        });
    }

    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '');
    const link = document.createElement('a');
    link.download = `cooccurrence_network_${timestamp}.png`;
    link.href = output.toDataURL('image/png');
    link.click();
}

function renderEmptyNetworkCanvas(containerId, unitLabel, minCooccurrence) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const scale = 2;
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    container.appendChild(canvas);
    const renderAtSize = (dimensions = null) => {
        const width = Math.max(280, Math.round(dimensions?.width || container.clientWidth || 720));
        const defaultHeight = width < 520 ? 360 : 440;
        const height = Math.max(240, Math.round(dimensions?.height || defaultHeight));
        canvas.width = width * scale;
        canvas.height = height * scale;
        canvas.style.width = '100%';
        canvas.style.height = `${height}px`;
        container.style.height = `${height}px`;
        drawCanvasMessage(
            canvas,
            `${unitLabel}単位で共起${minCooccurrence}回以上の関係がありません`,
            scale,
            width,
            height
        );
        renderNetworkLegend(containerId, [], {
            unitLabel,
            minCooccurrence,
            edgeCount: 0
        });
    };
    container.__easyStatResizeFigure = renderAtSize;
    renderAtSize();
}

/**
 * Jaccard係数上位の共起ネットワークを描画する。
 * @param {string} containerId
 * @param {Array<string[]>} units
 * @param {string[]} topWords
 * @param {Object<string, number>} termFreq
 * @param {Function} onClick
 * @param {{maxEdges?: number, minCooccurrence?: number, unitLabel?: string, filterMode?: 'top'|'threshold', threshold?: number}} [settings]
 */
export function plotCooccurrenceNetwork(
    containerId,
    units,
    topWords,
    termFreq,
    onClick,
    settings = {}
) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const maxEdges = Math.max(1, Number(settings.maxEdges) || 60);
    const minCooccurrence = Math.max(1, Number(settings.minCooccurrence) || 1);
    const filterMode = settings.filterMode === 'threshold' ? 'threshold' : 'top';
    const threshold = Math.max(0, Math.min(1, Number(settings.threshold) || 0));
    const unitLabel = settings.unitLabel || '文';
    const filters = {filterMode, threshold, maxEdges, minCooccurrence, standardize: settings.standardize};
    const twoMode = Boolean(settings.twoMode);
    const {categories, standardized, edges} = twoMode
        ? buildCategoryNetwork(units, topWords, filters)
        : {categories: new Map(), standardized: false, edges: buildCooccurrenceEdges(units, topWords, filters)};
    const download = container.closest('.tm-network-panel')?.querySelector('.download-btn');
    if (edges.length === 0) {
        renderEmptyNetworkCanvas(containerId, unitLabel, minCooccurrence);
        if (download) download.disabled = true;
        return { edgeCount: 0, nodeCount: 0, communityCount: 0 };
    }

    const activeNodes = [...new Set(edges.flatMap(edge => [edge.from, edge.to]))];
    const words = activeNodes.filter(node => !categories.has(node));
    const degrees = new Map(words.map(word => [word, 0]));
    if (twoMode) edges.forEach(e => degrees.set(e.from, degrees.get(e.from) + 1));
    const communities = twoMode
        ? Object.fromEntries(words.map(word => [word, Math.min(5, degrees.get(word))]))
        : detectCommunities(words, edges);
    const groups = groupCommunities(words, communities, termFreq);
    if (twoMode) {
        groups.sort((a, b) => a.id - b.id);
        groups.forEach(group => {
            group.degree = group.id === 5 ? '5+' : group.id;
            group.color = DEGREE_COLORS[group.id - 1];
            group.border = '#63696e';
        });
    }
    const betweenness = twoMode ? {} : computeBetweenness(words, edges);
    const styles = new Map(groups.map(group => [group.id, group]));
    const maxFrequency = Math.max(...words.map(node => termFreq[node] || 1), 1);
    const maxRadius = Math.max(24, Math.min(42, 200 / Math.sqrt(activeNodes.length)));
    const labelSize = 16;
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = `${labelSize}px sans-serif`;
    const nodes = activeNodes.map(id => {
        const category = categories.has(id);
        const label = category ? categories.get(id) : id;
        const group = styles.get(communities[id]);
        const size = category ? 24 : Math.max(10, Math.sqrt((termFreq[id] || 1) / maxFrequency) * maxRadius);
        const text = fitCanvasText(measure, label, 168);
        const halfWidth = Math.max(size, measure.measureText(text).width / 2 + 4);
        const border = category ? '#b95341' : group.border;
        const background = category ? '#fa927d' : group.color;
        const title = [label];
        if (!category) {
            title.push(`出現回数: ${termFreq[id]}`);
            if (!twoMode) title.push(`媒介中心性: ${betweenness[id].toFixed(3)}`);
        }
        return {
            id, label: text, size, halfWidth, title: createNetworkTooltip(title),
            shape: category ? 'square' : 'dot',
            color: {background, border, highlight: {background, border: '#0b427b'}},
            font: {
                size: labelSize, color: '#16191c', face: 'sans-serif',
                vadjust: -size - labelSize / 2 - 9, strokeWidth: 1.5, strokeColor: '#ffffff'
            }
        };
    });
    const visEdges = edges.map(edge => ({
        from: edge.from,
        to: edge.to,
        width: 0.6 + 3.8 * edge.weight,
        dashes: !twoMode && communities[edge.from] !== communities[edge.to] ? [4, 5] : false,
        title: createNetworkTooltip([
            `Jaccard: ${(edge.jaccard ?? edge.weight).toFixed(3)}`,
            ...(standardized ? [`調整後: ${edge.weight.toFixed(3)}`] : []),
            `共起: ${edge.intersection} ${unitLabel}`
        ]),
        color: { color: '#929597', highlight: '#2563eb', opacity: 0.82 }
    }));
    container.replaceChildren();
    const places = layoutNetwork(nodes, edges, container.clientWidth, container.clientHeight);
    const network = new vis.Network(container, {
        nodes: new vis.DataSet(nodes.map(({halfWidth, ...node}) => ({...node, ...places[node.id]}))),
        edges: new vis.DataSet(visEdges)
    }, {
        layout: { improvedLayout: false },
        physics: false,
        edges: {smooth: false},
        interaction: {hover: true, tooltipDelay: 150, navigationButtons: true, keyboard: false, zoomView: false}
    });

    network.on('click', params => {
        const id = params.nodes[0];
        if (id != null && !categories.has(id)) onClick?.(id);
    });
    function fit() {
        if (!container.isConnected || !container.clientWidth) return;
        const positions = network.getPositions();
        const range = (key, dimension) => {
            const min = Math.min(...nodes.map(n => positions[n.id][key] - n[dimension]));
            const max = Math.max(...nodes.map(n => positions[n.id][key] + n[dimension]));
            return {mid: (min + max) / 2, span: max - min};
        };
        const x = range('x', 'halfWidth'), y = range('y', 'size');
        const reserve = container.clientWidth < 540 ? 112 : 78;
        const scale = Math.max(0.05, Math.min(1.3, (container.clientWidth - 32) / x.span, (container.clientHeight - reserve) / y.span));
        network.moveTo({position: {x: x.mid, y: y.mid}, scale, offset: {x: 0, y: 17 - reserve / 2}, animation: false});
    }
    let lastWidth = container.clientWidth, lastHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
        const {clientWidth: w, clientHeight: h} = container;
        if (!w || !h || w === lastWidth && h === lastHeight) return;
        lastWidth = w;
        lastHeight = h;
        const coords = layoutNetwork(nodes, edges, w, h);
        for (const node of nodes) {
            const {x, y} = coords[node.id];
            network.moveNode(node.id, x, y);
        }
        fit();
    });
    observer.observe(container);
    container.__destroyNetwork = () => {
        observer.disconnect();
        network.destroy();
    };
    fit();
    network.redraw();
    container.__easyStatResizeFigure = dimensions => {
        const width = Math.max(280, Math.round(dimensions?.width || container.clientWidth || 720));
        const height = Math.max(240, Math.round(dimensions?.height || container.clientHeight || 500));
        const style = window.getComputedStyle(container);
        const horizontalInset = (Number.parseFloat(style.borderLeftWidth) || 0)
            + (Number.parseFloat(style.borderRightWidth) || 0)
            + (Number.parseFloat(style.paddingLeft) || 0)
            + (Number.parseFloat(style.paddingRight) || 0);
        const verticalInset = (Number.parseFloat(style.borderTopWidth) || 0)
            + (Number.parseFloat(style.borderBottomWidth) || 0)
            + (Number.parseFloat(style.paddingTop) || 0)
            + (Number.parseFloat(style.paddingBottom) || 0);
        const innerWidth = Math.max(1, Math.round(width - horizontalInset));
        const innerHeight = Math.max(1, Math.round(height - verticalInset));
        container.style.height = `${height}px`;
        network.setSize(`${innerWidth}px`, `${innerHeight}px`);
        network.redraw();
        window.requestAnimationFrame(fit);
    };

    const n = activeNodes.length;
    // KH Coder uses graph.density on the displayed undirected graph in both modes.
    const possible = n * (n - 1) / 2;
    const diagnostics = {
        unitLabel, minCooccurrence, filterMode, threshold, maxEdges, twoMode, standardized,
        edgeCount: edges.length, nodeCount: n, density: edges.length / possible,
        minimum: edges[edges.length - 1].weight,
        extraGroups: !twoMode && groups.length > COMMUNITY_COLORS.length
    };
    renderNetworkLegend(containerId, groups, diagnostics);
    renderEdgeTable(container, edges, categories, diagnostics);

    const downloadButton = document.querySelector(`.download-btn[data-target="${containerId}"]`);
    if (downloadButton) {
        const freshButton = downloadButton.cloneNode(true);
        downloadButton.replaceWith(freshButton);
        freshButton.addEventListener('click', event => {
            event.preventDefault();
            fit();
            network.redraw();
            downloadNetworkImage(containerId, groups, diagnostics);
        });
        freshButton.disabled = false;
    }

    return {
        edgeCount: edges.length,
        nodeCount: activeNodes.length,
        communityCount: groups.length,
        edges,
        communities,
        betweenness
    };
}
