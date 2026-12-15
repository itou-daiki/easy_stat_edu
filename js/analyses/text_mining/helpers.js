/**
 * @fileoverview テキストマイニングのヘルパー関数モジュール
 * ストップワード、トークナイザー初期化、画像ダウンロード機能を提供
 * @module text_mining/helpers
 */

import { getLocale, translateText } from '../../i18n.js';

// ======================================================================
// ストップワードリスト
// ======================================================================

/**
 * 日本語ストップワードセット
 * 助詞、助動詞、記号、一般的すぎる語を除外
 * @type {Set<string>}
 */
export const STOP_WORDS = new Set([
    // 助詞
    'の', 'に', 'は', 'を', 'た', 'が', 'で', 'て', 'と', 'し', 'れ', 'さ',
    'ある', 'いる', 'も', 'な', 'する', 'から', 'こと', 'として', 'い', 'や',
    'ない', 'この', 'ため', 'その', 'あと', 'よう', 'また', 'もの', 'という',
    'あり', 'まで', 'られ', 'なる', 'へ', 'か', 'だ', 'これ', 'によって',
    'により', 'おり', 'ね', 'よ', 'けど', 'でも', 'って', 'ので', 'なら',
    'でした', 'ます', 'です', 'ました', 'ません', 'ですが', 'ですね', 'ですよ',
    // ひらがな1文字（ほとんど助詞）
    'あ', 'い', 'う', 'え', 'お', 'ん',
    // 数字・記号
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    // その他一般的すぎる語
    'それ', 'これ', 'あれ', 'どれ', 'なに', 'どう', 'そう', 'ああ',
    'とき', 'ところ', 'ほう', 'ほど', 'まま', 'よる', 'なか', 'うち', 'つもり',
    'そのため', 'そのために', 'ために', 'ことに', 'ものに', 'ながら', 'かって',
    'について', 'に対して', 'において',
    // TinySegmenterで出やすい機能語・接尾的な断片
    'たけど', 'だけど', 'やすいけど', 'しやすい', 'にくい', 'がつい',
    'やすい', 'づらい', 'られる', 'くれる', 'される', 'できる'
]);

// ======================================================================
// トークナイザー
// ======================================================================

/** @type {Object|null} 正規化済みトークナイザー */
let tokenizer = null;
let sentenceSegmenter = null;
let sentenceSegmenterInitialized = false;

let tokenizerInfo = {
    engine: 'none',
    label: '未初期化',
    hasMorphology: false,
    warning: ''
};

/**
 * トークナイザーインスタンスを取得
 * @returns {Object|null} トークナイザー
 */
export function getTokenizer() {
    return tokenizer;
}

export function getTokenizerInfo() {
    return { ...tokenizerInfo };
}

/**
 * ブラウザ内蔵の単語分割器を、アプリ共通のトークン形式へ変換する。
 * 外部辞書を読み込まないため、静的ホスティングでもすぐに利用できる。
 * @param {Function} [SegmenterConstructor]
 * @returns {Object|null}
 */
export function createIntlSegmenterTokenizer(
    SegmenterConstructor = globalThis.Intl?.Segmenter
) {
    if (typeof SegmenterConstructor !== 'function') return null;

    try {
        const segmenter = new SegmenterConstructor('ja', { granularity: 'word' });
        return {
            engine: 'intl-segmenter',
            analyze(text) {
                return [...segmenter.segment(String(text || ''))]
                    .filter(part => part.isWordLike !== false && /\S/u.test(part.segment))
                    .map(part => ({
                        surface_form: part.segment,
                        basic_form: part.segment,
                        pos: '',
                        pos_detail_1: '',
                        start: part.index
                    }));
            }
        };
    } catch (error) {
        console.warn('Intl.Segmenter initialization failed. Falling back locally.', error);
        return null;
    }
}

/**
 * トークナイザーを初期化
 * @param {Function} [statusCallback] - ステータス更新コールバック
 * @returns {Promise<void>}
 */
export async function initTokenizer(statusCallback) {
    if (tokenizer) return;

    if (statusCallback) statusCallback('日本語テキスト解析を準備中...');

    const intlTokenizer = createIntlSegmenterTokenizer();
    if (intlTokenizer) {
        tokenizer = intlTokenizer;
        tokenizerInfo = {
            engine: 'intl-segmenter',
            label: 'ブラウザ内蔵（高速分かち書き）',
            hasMorphology: false,
            warning: '品詞は語形から推定し、活用形は原則として別の語として集計します。'
        };
        if (statusCallback) statusCallback('高速解析エンジンの準備完了');
        return;
    }

    if (typeof TinySegmenter === 'undefined') {
        throw new Error('日本語テキスト解析機能を読み込めませんでした');
    }

    const tinySegmenter = new TinySegmenter();
    tokenizer = {
        engine: 'tiny-segmenter',
        analyze(text) {
            let position = 0;
            return tinySegmenter.segment(String(text || '')).map(surface => {
                const start = position;
                position += surface.length;
                return {
                    surface_form: surface,
                    basic_form: surface,
                    pos: '',
                    pos_detail_1: '',
                    start
                };
            }).filter(token => /\S/u.test(token.surface_form));
        }
    };
    tokenizerInfo = {
        engine: 'tiny-segmenter',
        label: 'TinySegmenter（ローカル分かち書き）',
        hasMorphology: false,
        warning: '品詞は語形から推定し、活用形は原則として別の語として集計します。'
    };
    if (statusCallback) statusCallback('ローカル解析エンジンの準備完了');
}

// ======================================================================
// テキスト前処理・計算ロジック
// ======================================================================

const EDGE_PUNCTUATION = /^[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~、。！？「」『』（）［］【】〈〉《》・…〜￥]+|[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~、。！？「」『』（）［］【】〈〉《》・…〜￥]+$/g;
const SYMBOLS_ONLY = /^[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~、。！？「」『』（）［］【】〈〉《》・…ー〜￥]+$/;
const EXCLUDED_MORPH_POS = new Set(['助詞', '助動詞', '記号', 'フィラー', '接続詞']);

/**
 * 表記ゆれを少し抑えるため、単語を正規化する。
 * @param {string} token - トークン
 * @returns {string}
 */
export function normalizeToken(token) {
    if (token == null) return '';
    return String(token)
        .normalize('NFKC')
        .toLowerCase()
        .trim()
        .replace(EDGE_PUNCTUATION, '');
}

/**
 * 分析対象にするトークンかどうかを判定する。
 * @param {string} token - 正規化済みトークン
 * @returns {boolean}
 */
export function isContentToken(token) {
    if (!token) return false;
    if (token.length === 1 && !/^[\u3400-\u9fff々〆ヶ]$/u.test(token)) return false;
    if (STOP_WORDS.has(token)) return false;
    if (/^[ぁ-ん]+$/.test(token) && token.length <= 2) return false;
    if (/[っッ]$/.test(token)) return false;
    if (/^[0-9.,]+$/.test(token)) return false;
    if (/^[a-z]$/.test(token)) return false;
    if (SYMBOLS_ONLY.test(token)) return false;
    return true;
}

/**
 * Kuromojiの品詞を画面表示用の大分類に変換する。
 * @param {string} rawPos - 形態素解析器の品詞
 * @param {string} token - 基本形
 * @param {string} [posDetail] - 品詞細分類
 * @returns {'noun'|'proper_noun'|'verbal_noun'|'adjectival_noun'|'verb'|'adjective'|'adverb'|'adnominal'|'interjection'|'alnum'|'other'}
 */
export function mapPartOfSpeech(rawPos, token, posDetail = '') {
    const word = normalizeToken(token);
    if (/^[a-z][a-z0-9+.#-]*$/i.test(word) || /[0-9]/.test(word)) return 'alnum';
    if (rawPos === '名詞' && posDetail === '固有名詞') return 'proper_noun';
    if (rawPos === '名詞' && posDetail === 'サ変接続') return 'verbal_noun';
    if (rawPos === '名詞' && posDetail === '形容動詞語幹') return 'adjectival_noun';

    const map = {
        '名詞': 'noun',
        '動詞': 'verb',
        '形容詞': 'adjective',
        '副詞': 'adverb',
        '連体詞': 'adnominal',
        '感動詞': 'interjection'
    };
    return map[rawPos] || 'other';
}

/**
 * TinySegmenter利用時に、語形から大まかな品詞を推定する。
 * @param {string} token - 正規化済みトークン
 * @returns {'noun'|'verb'|'adjective'|'adverb'|'adnominal'|'interjection'|'alnum'|'other'}
 */
export function inferPartOfSpeech(token) {
    const word = normalizeToken(token);
    if (!word) return 'other';
    if (/^[a-z][a-z0-9+.#-]*$/i.test(word) || /[0-9]/.test(word)) return 'alnum';

    const adjectiveWords = new Set([
        '良い', '悪い', '楽しい', '難しい', '面白い', '面白', '便利', '簡単',
        '大変', '嬉しい', '軽い', '重い', '遅い', '早い', '高い', '低い',
        '必要', '重要', '安全', '活発'
    ]);
    if (adjectiveWords.has(word) || /(しい|ない|たい|やすい|づらい)$/.test(word)) {
        return 'adjective';
    }

    const verbWords = new Set([
        '分かる', '動かす', '疲れる', '困る', '思う', '思い', '感じる', '感じ',
        '増える', '増え', '高まる', '調べる', '調べ', '慣れる', '慣れ',
        '学ぶ', '学ん', '作る', '作り', '作れる', '聞ける', '見直す', '見直し',
        '見直せる', '返れる', '使う', '活用', '導入', '共有', '検索', '交流',
        '発表', '理解', '指導', '研修', '勉強', '集中', '操作'
    ]);
    if (verbWords.has(word) || /(する|した|して|できる|される|られる|える|ける|れる|める|ます)$/.test(word)) {
        return 'verb';
    }

    if (/^[\u3040-\u30ffー]+$/.test(word)) return 'noun';
    if (/[\u3400-\u9fff]/.test(word)) return 'noun';
    return 'other';
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitByForcedTerms(text, forcedTerms) {
    const normalizedText = String(text || '').normalize('NFKC');
    const terms = [...new Set((forcedTerms || [])
        .map(normalizeToken)
        .filter(Boolean))]
        .sort((a, b) => b.length - a.length);

    if (terms.length === 0) return [{ text: normalizedText, forced: false }];

    const forcedSet = new Set(terms);
    const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'giu');
    return normalizedText
        .split(pattern)
        .filter(Boolean)
        .map(part => ({
            text: part,
            forced: forcedSet.has(normalizeToken(part))
        }));
}

// ======================================================================
// 複合語の結合（分かち書きで分かれてしまう語を1語に戻す）
// ======================================================================

/**
 * 学校でよく使う複合語。分かち書きで2語以上に分かれるものだけを載せる。
 * 1文字の接尾語で終わる語（文化祭・生徒会など）は COMPOUND_SUFFIXES で結合するため載せない。
 * @type {Set<string>}
 */
export const SCHOOL_COMPOUND_TERMS = new Set([
    '部活動', '部活', '実行委員', '学級委員', '家庭学習', '学校生活', '学校行事', '休み時間', '授業中',
    '定期テスト', '小テスト', '中間テスト', '期末テスト', '共通テスト', '推薦入試', '英検',
    '球技大会', '合唱コンクール', '職場体験', '探究学習', '校外学習', '課題研究', '学習意欲',
    '読書週間', 'お化け屋敷', 'グループ活動', 'オープンキャンパス'
]);

/**
 * 前の語に付いて1語になる1文字の漢字（例：文化＋祭、吹奏楽＋部、生徒＋会、卒業＋式、積極＋的）
 * @type {Set<string>}
 */
export const COMPOUND_SUFFIXES = new Set(['祭', '部', '会', '式', '室', '店', '的', '館']);

const ENDS_WITH_KANJI = /[㐀-鿿々]$/u;
const COMPOUND_PART = /^[㐀-鿿々ァ-ヶー]+$/u;
const MAX_COMPOUND_PARTS = 4;

function isAdjacent(previous, next) {
    return Number.isInteger(previous?.start) && Number.isInteger(next?.start)
        && previous.start + String(previous.surface_form).length === next.start;
}

function joinTokens(tokens) {
    const surface = tokens.map(token => token.surface_form).join('');
    return { surface_form: surface, basic_form: surface, pos: '名詞', pos_detail_1: '', start: tokens[0].start };
}

/** tokens[index] から隣り合う語をつなぎ、compoundTerms に載っている最も長い語を探す */
function findCompoundRun(tokens, index, compoundTerms) {
    for (let length = Math.min(MAX_COMPOUND_PARTS, tokens.length - index); length >= 2; length--) {
        const run = tokens.slice(index, index + length);
        if (!run.every((token, i) => i === 0 || isAdjacent(run[i - 1], token))) continue;
        if (compoundTerms.has(normalizeToken(run.map(token => token.surface_form).join('')))) return run;
    }
    return null;
}

/**
 * 分かち書きで分かれた複合語を1語に戻す。
 * 1) compoundTerms に載っている語（部活動・家庭学習など）
 * 2) 漢字で終わる語＋1文字の接尾語（文化＋祭、生徒＋会など）
 * 位置情報（start）がないトークンは、隣り合っているか分からないため結合しない。
 * @param {Array<{surface_form: string, start?: number}>} tokens
 * @param {Set<string>} [compoundTerms]
 * @returns {Array<Object>}
 */
export function mergeCompoundTokens(tokens, compoundTerms = SCHOOL_COMPOUND_TERMS) {
    const merged = [];
    let index = 0;
    while (index < tokens.length) {
        const run = findCompoundRun(tokens, index, compoundTerms);
        let current = run ? joinTokens(run) : tokens[index];
        index += run ? run.length : 1;

        // 「実行委員＋会」のように、つないだ後にも接尾語が続く場合はさらにつなぐ
        while (index < tokens.length
            && COMPOUND_SUFFIXES.has(tokens[index].surface_form)
            && ENDS_WITH_KANJI.test(current.surface_form)
            && isAdjacent(current, tokens[index])) {
            current = joinTokens([current, tokens[index]]);
            index += 1;
        }
        merged.push(current);
    }
    return merged;
}

// 動詞の活用語尾として続きやすい文字（「手伝った」の「っ」など）
const VERB_ENDING_START = /^[っうくぐすつぬぶむるいきぎしちにびみりえけげせてねべめれわ]/u;

/** 最後の語が1文字の漢字で、そのあとに活用語尾が続く（＝動詞の一部らしい）か */
function looksLikeVerbStem(lastToken, text) {
    const surface = String(lastToken.surface_form);
    if (surface.length !== 1 || COMPOUND_SUFFIXES.has(surface) || !Number.isInteger(lastToken.start)) return false;
    return VERB_ENDING_START.test(text.slice(lastToken.start + 1));
}

/**
 * 強制抽出語の候補（おすすめ）を探す。
 * 分かち書きで分かれた、漢字・カタカナだけの語が隣り合って何度も現れる並び（例：文化＋祭、模擬＋店）を候補にする。
 * @param {string[]} texts - 文書の配列
 * @param {Object} tokenizerInstance - initTokenizerで生成したトークナイザー
 * @param {{minCount?: number, limit?: number, exclude?: string[]}} [options]
 * @returns {Array<{term: string, count: number}>} 出現回数の多い順
 */
export function suggestForceTerms(texts, tokenizerInstance, options = {}) {
    const minCount = options.minCount ?? 2;
    const limit = options.limit ?? 30;
    const exclude = new Set((options.exclude || []).map(normalizeToken));
    const counts = new Map();
    const add = term => {
        const normalized = normalizeToken(term);
        if (!normalized || exclude.has(normalized) || STOP_WORDS.has(normalized)) return;
        counts.set(normalized, (counts.get(normalized) || 0) + 1);
    };

    (texts || []).forEach(text => {
        if (!text || !tokenizerInstance?.analyze) return;
        const normalizedText = String(text).normalize('NFKC');
        const tokens = tokenizerInstance.analyze(normalizedText);
        let index = 0;
        while (index < tokens.length) {
            // 学校の複合語（ひらがなを含む「お化け屋敷」なども）
            const known = findCompoundRun(tokens, index, SCHOOL_COMPOUND_TERMS);
            if (known) {
                add(known.map(token => token.surface_form).join(''));
                index += known.length;
                continue;
            }
            // 漢字・カタカナだけの語が隣り合って続く並び
            let end = index;
            while (end + 1 < tokens.length
                && end - index + 1 < MAX_COMPOUND_PARTS
                && COMPOUND_PART.test(tokens[end].surface_form)
                && COMPOUND_PART.test(tokens[end + 1].surface_form)
                && isAdjacent(tokens[end], tokens[end + 1])) {
                end += 1;
            }
            if (end > index && !looksLikeVerbStem(tokens[end], normalizedText)) {
                add(tokens.slice(index, end + 1).map(token => token.surface_form).join(''));
            }
            index = end + 1;
        }
    });

    return [...counts.entries()]
        .filter(([, count]) => count >= minCount)
        .map(([term, count]) => ({ term, count }))
        .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, 'ja'))
        .slice(0, limit);
}

/**
 * 文書を基本形・品詞付きで解析する。
 * @param {string} text - 文書テキスト
 * @param {Object} tokenizerInstance - initTokenizerで生成したトークナイザー
 * @param {{forceTerms?: string[], stopWords?: Set<string>, mergeCompounds?: boolean}} [options]
 * @returns {Array<{term: string, surface: string, pos: string, rawPos: string, posDetail: string, forced: boolean}>}
 */
export function analyzeDocument(text, tokenizerInstance, options = {}) {
    if (!text || typeof text !== 'string' || !tokenizerInstance?.analyze) return [];

    const customStopWords = new Set(
        [...(options.stopWords || [])].map(normalizeToken).filter(Boolean)
    );
    const analyzed = [];

    let offset = 0;
    splitByForcedTerms(text, options.forceTerms).forEach(part => {
        const start = offset;
        offset += part.text.length;
        if (part.forced) {
            const term = normalizeToken(part.text);
            if (term && !customStopWords.has(term)) {
                analyzed.push({
                    term,
                    surface: part.text,
                    start,
                    pos: 'noun',
                    rawPos: '強制抽出語',
                    posDetail: '',
                    forced: true
                });
            }
            return;
        }

        const rawTokens = tokenizerInstance.analyze(part.text);
        const tokens = options.mergeCompounds === false ? rawTokens : mergeCompoundTokens(rawTokens);
        tokens.forEach(rawToken => {
            const surface = String(rawToken.surface_form ?? rawToken.word ?? '');
            const basic = rawToken.basic_form && rawToken.basic_form !== '*'
                ? rawToken.basic_form
                : surface;
            const term = normalizeToken(basic);
            const surfaceNormalized = normalizeToken(surface);
            const rawPos = String(rawToken.pos || '');
            const posDetail = String(rawToken.pos_detail_1 || '');

            if (EXCLUDED_MORPH_POS.has(rawPos)) return;
            if (tokenizerInstance.engine === 'mecab') {
                if (rawPos === '接頭詞' || posDetail === '接尾' || posDetail === '非自立'
                    || posDetail === '代名詞' || posDetail === '数') return;
                if (/^[ぁ-んー]+$/u.test(term) && ['名詞', '動詞', '副詞', '形容詞'].includes(rawPos)) return;
            }
            if (customStopWords.has(term) || customStopWords.has(surfaceNormalized)) return;
            if (!isContentToken(term)) return;

            analyzed.push({
                term,
                surface,
                start: start + rawToken.start,
                pos: tokenizerInstance.engine === 'kuromoji' || tokenizerInstance.engine === 'mecab'
                    ? mapPartOfSpeech(rawPos, term, posDetail)
                    : inferPartOfSpeech(term),
                rawPos,
                posDetail,
                forced: false
            });
        });
    });

    return analyzed;
}

/**
 * 1行を1文書としてトークン配列を返す（ストップワード等を除外）。
 * @param {string} text - 文書テキスト
 * @param {Object} tokenizer - TinySegmenter インスタンス
 * @param {{forceTerms?: string[], stopWords?: Set<string>}} [options]
 * @returns {string[]}
 */
export function tokenizeDocument(text, tokenizer, options = {}) {
    return analyzeDocument(text, tokenizer, options).map(token => token.term);
}

export function buildAnalyzedItem(item, tokenizer, extractionOptions) {
    const rawSentences = splitTextIntoSentences(item.text);
    const sentenceTexts = rawSentences.length > 0 ? rawSentences : [item.text];
    const sentences = sentenceTexts.map(original => {
        const tokens = analyzeDocument(original, tokenizer, extractionOptions)
            .filter(token => !extractionOptions.pos || extractionOptions.pos.has(token.pos));
        return {
            original,
            tokens,
            terms: tokens.map(token => token.term),
            sourceId: item.id
        };
    });

    return {
        ...item,
        sentences,
        tokens: sentences.flatMap(sentence => sentence.tokens),
        terms: sentences.flatMap(sentence => sentence.terms)
    };
}

/**
 * 共起分析・KWIC用にテキストを文単位へ分割する。
 * @param {string} text - 文書テキスト
 * @returns {string[]}
 */
export function splitTextIntoSentences(text) {
    if (!text || typeof text !== 'string') return [];
    if (!sentenceSegmenterInitialized) {
        sentenceSegmenterInitialized = true;
        try {
            sentenceSegmenter = typeof globalThis.Intl?.Segmenter === 'function'
                ? new Intl.Segmenter('ja', { granularity: 'sentence' })
                : null;
        } catch (error) {
            console.warn('Sentence segmentation failed. Using punctuation fallback.', error);
            sentenceSegmenter = null;
        }
    }
    if (sentenceSegmenter) {
        return [...sentenceSegmenter.segment(text)]
            .map(part => part.segment.trim().replace(/[。！？!?．.]+$/u, '').trim())
            .filter(Boolean);
    }
    return text
        .split(/[。！？!?．.\n\r]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0);
}

/**
 * 文書集合に対して語の頻度、文書頻度、TF-IDFを計算する。
 * TF は文書長で正規化し、IDF は log((1 + N) / (1 + df)) を使う。
 * カテゴリ別分析では options.idfLookup に全体コーパスの IDF を渡すことで、
 * カテゴリ内だけで過度に重みが変わる問題を抑える。
 * @param {Array<string[]>} documents - 各文書のトークン配列（1行＝1文書）
 * @param {{idfLookup?: Object<string, number>}} [options]
 * @returns {{ termTfIdf: Array<[string, number]>, termDf: Object<string, number>, termDocumentRate: Object<string, number>, termFreq: Object<string, number>, termIdf: Object<string, number>, documentCount: number }}
 */
export function computeTermMetrics(documents, options = {}) {
    const docs = Array.isArray(documents) ? documents : [];
    const N = docs.length;
    if (N === 0) {
        return {
            termTfIdf: [],
            termDf: {},
            termDocumentRate: {},
            termFreq: {},
            termIdf: {},
            documentCount: 0
        };
    }

    const termFreq = Object.create(null);
    const docFreq = Object.create(null);
    const tfIdfByTerm = Object.create(null);
    docs.forEach(tokens => {
        if (!Array.isArray(tokens)) return;
        const seen = new Set();
        for (const term of tokens) {
            termFreq[term] = (termFreq[term] || 0) + 1;
            tfIdfByTerm[term] = (tfIdfByTerm[term] || 0) + 1 / tokens.length;
            seen.add(term);
        }
        for (const term of seen) docFreq[term] = (docFreq[term] || 0) + 1;
    });

    const termIdf = Object.create(null);
    const termDocumentRate = Object.create(null);
    for (const t of Object.keys(termFreq)) {
        termIdf[t] = options.idfLookup?.[t] ?? Math.log((1 + N) / (1 + docFreq[t]));
        termDocumentRate[t] = docFreq[t] / N;
        tfIdfByTerm[t] *= termIdf[t];
    }

    const termTfIdf = Object.entries(tfIdfByTerm)
        .sort((a, b) => b[1] - a[1] || (termFreq[b[0]] || 0) - (termFreq[a[0]] || 0) || a[0].localeCompare(b[0], 'ja'));

    return {
        termTfIdf,
        termDf: docFreq,
        termDocumentRate,
        termFreq,
        termIdf,
        documentCount: N
    };
}

function standardNormalCdf(value) {
    const x = Math.abs(value) / Math.sqrt(2);
    const t = 1 / (1 + 0.3275911 * x);
    const polynomial = (((((1.061405429 * t - 1.453152027) * t)
        + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    const erf = 1 - polynomial * Math.exp(-x * x);
    return value >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

function benjaminiHochberg(entries) {
    const sorted = entries
        .map((entry, index) => ({ entry, index }))
        .sort((a, b) => a.entry.p - b.entry.p);
    let previous = 1;

    for (let rank = sorted.length; rank >= 1; rank--) {
        const item = sorted[rank - 1];
        const adjusted = Math.min(previous, item.entry.p * sorted.length / rank, 1);
        item.entry.q = adjusted;
        previous = adjusted;
    }
    return entries;
}

/**
 * カテゴリごとの特徴語を文書出現の2×2表から算出する。
 * z は調整済み標準化残差、q はカテゴリ内でのBenjamini-Hochberg補正値。
 * @param {Array<{category: *, tokens: string[]}>} records
 * @param {{minDocumentFrequency?: number}} [options]
 * @returns {Object<string, Array<{term: string, z: number, p: number, q: number, logOdds: number, inCategory: number, outsideCategory: number, categoryRate: number, outsideRate: number}>>}
 */
export function computeCategorySpecificity(records, options = {}) {
    const validRecords = (Array.isArray(records) ? records : [])
        .filter(record => record && record.category != null && Array.isArray(record.tokens));
    const totalDocuments = validRecords.length;
    const minDf = Math.max(1, Number(options.minDocumentFrequency) || 1);
    if (totalDocuments === 0) return {};

    const categories = [...new Set(validRecords.map(record => String(record.category)))];
    const globalDf = Object.create(null);
    const categorySizes = Object.fromEntries(categories.map(category => [category, 0]));
    const categoryDf = Object.fromEntries(categories.map(category => [category, Object.create(null)]));
    validRecords.forEach(record => {
        const category = String(record.category);
        const terms = new Set(record.tokens);
        categorySizes[category]++;
        terms.forEach(term => {
            globalDf[term] = (globalDf[term] || 0) + 1;
            categoryDf[category][term] = (categoryDf[category][term] || 0) + 1;
        });
    });

    const result = Object.create(null);
    categories.forEach(category => {
        const categoryDocuments = categorySizes[category];
        const outsideDocuments = totalDocuments - categoryDocuments;
        if (categoryDocuments === 0 || outsideDocuments === 0) {
            result[category] = [];
            return;
        }

        const rows = [];
        Object.entries(globalDf).forEach(([term, totalWithTerm]) => {
            if (totalWithTerm < minDf || totalWithTerm >= totalDocuments) return;

            const inCategory = categoryDf[category][term] || 0;
            const outsideCategory = totalWithTerm - inCategory;
            const expected = categoryDocuments * totalWithTerm / totalDocuments;
            const rowShare = categoryDocuments / totalDocuments;
            const termShare = totalWithTerm / totalDocuments;
            const denominator = Math.sqrt(expected * (1 - rowShare) * (1 - termShare));
            if (!(denominator > 0)) return;

            const z = (inCategory - expected) / denominator;
            const p = Math.max(0, Math.min(1, 2 * (1 - standardNormalCdf(Math.abs(z)))));
            const b = categoryDocuments - inCategory;
            const d = outsideDocuments - outsideCategory;
            const logOdds = Math.log((inCategory + 0.5) / (b + 0.5))
                - Math.log((outsideCategory + 0.5) / (d + 0.5));

            rows.push({
                term,
                z,
                p,
                q: 1,
                logOdds,
                jaccard: inCategory / (categoryDocuments + outsideCategory),
                inCategory,
                outsideCategory,
                categoryDocuments,
                outsideDocuments,
                totalWithTerm,
                categoryRate: inCategory / categoryDocuments,
                outsideRate: outsideCategory / outsideDocuments
            });
        });

        benjaminiHochberg(rows);
        result[category] = rows.sort((a, b) =>
            b.z - a.z
            || b.inCategory - a.inCategory
            || a.term.localeCompare(b.term, 'ja')
        );
    });

    return result;
}

/**
 * カテゴリ別の特徴度を、同じ語について全群を横並びに比較できる行へ変換する。
 * @param {Object<string, Array<Object>>} categorySpecificity - computeCategorySpecificityの結果
 * @param {Array<string|number>} categories - 表示順のカテゴリ
 * @param {{termFrequency?: Object<string, number>, groupSizes?: Object<string, number>, minFrequency?: number, limit?: number}} [options]
 * @returns {Array<{term: string, groups: Object<string, Object>, maxAbsZ: number, rateSpread: number, minQ: number, globalFrequency: number}>}
 */
export function buildGroupComparisonRows(categorySpecificity, categories, options = {}) {
    const categoryNames = [...new Set((categories || []).map(category => String(category)))];
    if (categoryNames.length < 2) return [];

    const frequency = options.termFrequency || {};
    const groupSizes = options.groupSizes || {};
    const minFrequency = Math.max(1, Number(options.minFrequency) || 1);
    const limit = Math.max(1, Number(options.limit) || 30);
    const maps = Object.fromEntries(categoryNames.map(category => [
        category,
        new Map((categorySpecificity?.[category] || []).map(row => [row.term, row]))
    ]));
    const terms = new Set();
    categoryNames.forEach(category => {
        maps[category].forEach((_row, term) => terms.add(term));
    });

    return [...terms].map(term => {
        const groups = Object.create(null);
        categoryNames.forEach(category => {
            const source = maps[category].get(term);
            const configuredSize = Number(groupSizes[category]);
            const documentCount = source?.categoryDocuments
                ?? (Number.isFinite(configuredSize) ? configuredSize : 0);
            groups[category] = {
                count: source?.inCategory || 0,
                documentCount,
                rate: source?.categoryRate || 0,
                z: source?.z || 0,
                q: Number.isFinite(source?.q) ? source.q : 1
            };
        });

        const values = Object.values(groups);
        const rates = values.map(group => group.rate);
        const maxAbsZ = Math.max(...values.map(group => Math.abs(group.z)), 0);
        const rateSpread = Math.max(...rates) - Math.min(...rates);
        const minQ = Math.min(...values.map(group => group.q), 1);
        const fallbackFrequency = values.reduce((sum, group) => sum + group.count, 0);
        return {
            term,
            groups,
            maxAbsZ,
            rateSpread,
            minQ,
            globalFrequency: frequency[term] ?? fallbackFrequency
        };
    }).filter(row =>
        row.globalFrequency >= minFrequency
        && (row.maxAbsZ > 0 || row.rateSpread > 0)
    ).sort((a, b) =>
        Number(b.minQ < 0.05) - Number(a.minQ < 0.05)
        || b.maxAbsZ - a.maxAbsZ
        || b.rateSpread - a.rateSpread
        || b.globalFrequency - a.globalFrequency
        || a.term.localeCompare(b.term, 'ja')
    ).slice(0, limit);
}

/**
 * 文単位の語出現から共起エッジを作成する。
 * 重みは「同じ文に出現した文集合」の Jaccard 係数。
 * @param {Array<string[]>} sentences - 文ごとのトークン配列
 * @param {string[]} topWords - 対象語
 * @param {{threshold?: number, maxEdges?: number, minCooccurrence?: number, filterMode?: 'top'|'threshold'}} [options]
 * @returns {Array<{from: string, to: string, weight: number, intersection: number, fromCount: number, toCount: number}>}
 */
export function buildCooccurrenceEdges(sentences, topWords, options = {}) {
    const minCooccurrence = Math.max(1, options.minCooccurrence ?? 1);
    const words = [...new Set(Array.isArray(topWords) ? topWords : [])];
    const edges = [];
    const wordIndexes = new Map(words.map((word, index) => [word, index]));
    const presenceCounts = Object.fromEntries(words.map(word => [word, 0]));
    const pairCounts = new Map();

    (Array.isArray(sentences) ? sentences : []).forEach(tokens => {
        const activeIndexes = [...new Set((tokens || [])
            .map(token => wordIndexes.get(token))
            .filter(index => index !== undefined))]
            .sort((a, b) => a - b);

        activeIndexes.forEach(index => {
            presenceCounts[words[index]]++;
        });
        for (let i = 0; i < activeIndexes.length; i++) {
            for (let j = i + 1; j < activeIndexes.length; j++) {
                const key = `${activeIndexes[i]}:${activeIndexes[j]}`;
                pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
            }
        }
    });

    pairCounts.forEach((intersection, key) => {
        if (intersection < minCooccurrence) return;
        const [fromIndex, toIndex] = key.split(':').map(Number);
        const from = words[fromIndex];
        const to = words[toIndex];
        const fromCount = presenceCounts[from];
        const toCount = presenceCounts[to];
        const union = fromCount + toCount - intersection;
        const weight = union > 0 ? intersection / union : 0;
        edges.push({
            from,
            to,
            weight,
            intersection,
            fromCount,
            toCount
        });
    });

    return selectNetworkEdges(edges, options);
}

// R の quantile(type = 7) と同じ境界で、境界上の同点をすべて残す。
function selectNetworkEdges(edges, options) {
    edges.sort((a, b) => b.weight - a.weight || b.intersection - a.intersection
        || a.from.localeCompare(b.from, 'ja') || a.to.localeCompare(b.to, 'ja'));
    if (options.filterMode === 'threshold') {
        return edges.filter(edge => edge.weight >= (options.threshold ?? 0));
    }
    const n = edges.length;
    const limit = Math.max(1, Math.floor(options.maxEdges ?? 60));
    if (limit >= n) return edges;
    const rank = (n - 1) * limit / n;
    const upper = Math.floor(rank);
    const cutoff = edges[upper].weight + (rank - upper) * (edges[upper + 1].weight - edges[upper].weight);
    return edges.filter(edge => edge.weight >= cutoff);
}

// 語と外部変数の二部グラフ。欠損カテゴリは語側・カテゴリ側の両方から除く。
export function buildCategoryNetwork(records, words, options = {}) {
    const terms = new Set(words);
    const groups = new Map();
    const df = new Map();
    const categories = new Map();
    for (const {category, tokens} of records) {
        if (category == null || !String(category).trim()) continue;
        const name = String(category);
        if (!groups.has(name)) groups.set(name, { size: 0, hits: new Map() });
        const group = groups.get(name);
        group.size++;
        for (const word of new Set(tokens)) {
            if (!terms.has(word)) continue;
            df.set(word, (df.get(word) || 0) + 1);
            group.hits.set(word, (group.hits.get(word) || 0) + 1);
        }
    }
    const edges = [];
    let min = Infinity, max = 0, low = Infinity, high = -Infinity;
    for (const [name, {size, hits}] of groups) {
        let to = 'category-' + categories.size;
        while (terms.has(to) || categories.has(to)) to += '_';
        categories.set(to, name);
        const start = edges.length;
        let sum = 0;
        for (const [from, intersection] of hits) {
            const fromCount = df.get(from);
            const jaccard = intersection / (fromCount + size - intersection);
            edges.push({from, to, intersection, fromCount, toCount: size, jaccard, weight: jaccard});
            min = Math.min(min, jaccard);
            max = Math.max(max, jaccard);
            sum += jaccard;
        }
        // KH Coder の係数標準化は、0 の組も含む群別平均を引き、全体で再尺度化する。
        const mean = sum / Math.max(1, terms.size);
        if (hits.size < terms.size) low = Math.min(low, -mean);
        for (let i = start; i < edges.length; i++) {
            const centered = edges[i].jaccard - mean;
            edges[i].centered = centered;
            low = Math.min(low, centered);
            high = Math.max(high, centered);
        }
    }
    const standardized = options.standardize !== false && high > low && max > min;
    if (standardized) {
        for (const edge of edges) {
            edge.weight = min + (edge.centered - low) * (max - min) / (high - low);
        }
    }
    const eligible = edges.filter(e => e.intersection >= (options.minCooccurrence ?? 1));
    return { categories, standardized, edges: selectNetworkEdges(eligible, options) };
}

// ======================================================================
// 画像ダウンロード
// ======================================================================

function greatestCommonDivisor(left, right) {
    let a = Math.abs(Math.round(left));
    let b = Math.abs(Math.round(right));
    while (b > 0) {
        [a, b] = [b, a % b];
    }
    return Math.max(a, 1);
}

function parseCanvasAspectDimensions(aspectRatioKey) {
    const match = String(aspectRatioKey || '').trim().match(
        /^(\d+(?:\.\d{1,3})?):(\d+(?:\.\d{1,3})?)$/
    );
    if (!match) return null;

    const width = Number(match[1]);
    const height = Number(match[2]);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return null;
    }

    const decimals = Math.min(
        3,
        Math.max(
            (match[1].split('.')[1] || '').length,
            (match[2].split('.')[1] || '').length
        )
    );
    const scale = 10 ** decimals;
    const scaledWidth = Math.max(1, Math.round(width * scale));
    const scaledHeight = Math.max(1, Math.round(height * scale));
    const divisor = greatestCommonDivisor(scaledWidth, scaledHeight);
    return [scaledWidth / divisor, scaledHeight / divisor];
}

/**
 * 固定比率が選ばれている場合、タイトル・凡例を含む保存画像全体の比率を保つ。
 * 描画本体は拡大縮小せず、追加した余白の中央へ配置する。
 */
export function resolveCanvasExportFrame(
    sourceWidth,
    sourceHeight,
    titleHeight = 0,
    legendHeight = 0,
    aspectRatioKey = 'auto'
) {
    const contentWidth = Math.max(1, Math.round(Number(sourceWidth) || 0));
    const contentHeight = Math.max(1, Math.round(Number(sourceHeight) || 0));
    const topHeight = Math.max(0, Math.round(Number(titleHeight) || 0));
    const bottomHeight = Math.max(0, Math.round(Number(legendHeight) || 0));
    const naturalHeight = topHeight + contentHeight + bottomHeight;
    const ratioDimensions = parseCanvasAspectDimensions(aspectRatioKey);

    let width = contentWidth;
    let height = naturalHeight;
    if (ratioDimensions) {
        const [ratioWidth, ratioHeight] = ratioDimensions;
        const unit = Math.max(
            1,
            Math.ceil(contentWidth / ratioWidth),
            Math.ceil(naturalHeight / ratioHeight)
        );
        width = ratioWidth * unit;
        height = ratioHeight * unit;
    }

    const stackY = Math.floor((height - naturalHeight) / 2);
    const contentX = Math.floor((width - contentWidth) / 2);
    return {
        width,
        height,
        stackY,
        contentX,
        contentY: stackY + topHeight,
        legendY: stackY + topHeight + contentHeight
    };
}

/**
 * Canvas要素を画像としてダウンロード
 * @param {string} targetId - ダウンロード対象のCanvas要素ID
 */
export async function downloadCanvasAsImage(targetId) {
    let canvas = document.getElementById(targetId);

    // vis-networkの場合、内部のcanvasを取得
    if (!canvas || canvas.tagName !== 'CANVAS') {
        const container = document.getElementById(targetId);
        if (container) {
            canvas = container.querySelector('canvas');
        }
    }

    if (!canvas) {
        alert('画像の取得に失敗しました。');
        return;
    }

    try {
        if (canvas.__easyStatRenderPromise) {
            await canvas.__easyStatRenderPromise;
        }
        await new Promise(resolve => window.requestAnimationFrame(resolve));
        const displayWidth = canvas.getBoundingClientRect().width || canvas.width;
        const scale = Math.max(1, canvas.width / Math.max(displayWidth, 1));
        let legendItems = [];
        try {
            legendItems = JSON.parse(canvas.dataset.legendItems || '[]');
        } catch {
            legendItems = [];
        }
        const legendMetricSource = canvas.dataset.legendMetric || '';
        const legendMetric = getLocale() === 'en'
            ? translateText(legendMetricSource, 'en')
            : legendMetricSource;
        const english = getLocale() === 'en';
        const localizedLegendItems = legendItems.map(item => ({
            ...item,
            localizedLabel: english
                ? translateText(String(item.label || ''), 'en')
                : String(item.label || '')
        }));
        const visualTitle = canvas.dataset.visualTitle || '';
        const titleHeight = visualTitle ? Math.round(72 * scale) : 0;
        const showLegend = canvas.dataset.visualLegendVisible !== 'false';
        const legendPadding = 24 * scale;
        const measureContext = document.createElement('canvas').getContext('2d');
        measureContext.font = `${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
        const widestLegendItem = localizedLegendItems.reduce(
            (width, item) => Math.max(width, measureContext.measureText(item.localizedLabel).width),
            0
        );
        const minimumLegendColumnWidth = Math.max(160 * scale, widestLegendItem + 48 * scale);
        const availableLegendWidth = Math.max(1, canvas.width - legendPadding * 2);
        const legendColumns = Math.max(
            1,
            Math.min(
                3,
                Math.max(localizedLegendItems.length, 1),
                Math.floor(availableLegendWidth / minimumLegendColumnWidth) || 1
            )
        );
        const legendRows = Math.ceil(localizedLegendItems.length / legendColumns);
        const legendHeight = showLegend && (legendMetric || localizedLegendItems.length > 0)
            ? Math.round((120 + legendRows * 42) * scale)
            : 0;
        const exportFrame = resolveCanvasExportFrame(
            canvas.width,
            canvas.height,
            titleHeight,
            legendHeight,
            canvas.dataset.visualAspectRatio || 'auto'
        );

        // 画面上のタイトル・凡例設定を含むCanvasを作成して合成
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = exportFrame.width;
        tempCanvas.height = exportFrame.height;
        const ctx = tempCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // 白背景で塗りつぶし
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

        if (titleHeight > 0) {
            let titleFontSize = 22 * scale;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#1f2937';
            ctx.font = `bold ${titleFontSize}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            while (titleFontSize > 12 * scale
                && ctx.measureText(visualTitle).width > tempCanvas.width - 48 * scale) {
                titleFontSize -= scale;
                ctx.font = `bold ${titleFontSize}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            }
            ctx.fillText(
                visualTitle,
                tempCanvas.width / 2,
                exportFrame.stackY + titleHeight / 2
            );
            ctx.textAlign = 'left';
        }

        // 元の画像を重ねる
        ctx.drawImage(canvas, exportFrame.contentX, exportFrame.contentY);

        if (legendHeight > 0) {
            const top = exportFrame.legendY;
            const padding = legendPadding;
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(0, top, tempCanvas.width, legendHeight);
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = Math.max(1, scale);
            ctx.beginPath();
            ctx.moveTo(0, top);
            ctx.lineTo(tempCanvas.width, top);
            ctx.stroke();

            ctx.textBaseline = 'top';
            ctx.fillStyle = '#334155';
            ctx.font = `bold ${18 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            ctx.fillText(
                getLocale() === 'en' ? 'Meaning of color and size' : '色と大きさの意味',
                padding,
                top + padding
            );
            ctx.font = `${14 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
            ctx.fillStyle = '#475569';
            ctx.fillText(legendMetric, padding, top + padding + 30 * scale);

            localizedLegendItems.forEach((item, index) => {
                const column = index % legendColumns;
                const row = Math.floor(index / legendColumns);
                const itemX = padding + column * ((tempCanvas.width - padding * 2) / legendColumns);
                const itemY = top + padding + (66 + row * 42) * scale;
                ctx.fillStyle = item.color || '#64748b';
                ctx.beginPath();
                ctx.arc(itemX + 8 * scale, itemY + 8 * scale, 7 * scale, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#334155';
                ctx.font = `${13 * scale}px "Helvetica Neue", "Yu Gothic", sans-serif`;
                ctx.fillText(item.localizedLabel, itemX + 22 * scale, itemY);
            });
        }

        // ダウンロード処理
        const link = document.createElement('a');
        const timestamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '');
        let prefix = 'text_mining';
        if (targetId.includes('wordcloud-feature')) prefix = 'wordcloud_category_feature';
        else if (targetId.includes('wordcloud-tfidf')) prefix = 'wordcloud_tfidf';
        else if (targetId.includes('wordcloud')) prefix = 'wordcloud_frequency';
        else if (targetId.includes('network')) prefix = 'cooccurrence_network';
        const filename = `${prefix}_${timestamp}.png`;

        link.download = filename;
        link.href = tempCanvas.toDataURL('image/png');
        link.click();
    } catch (error) {
        console.error('ダウンロードエラー:', error);
        alert('画像のダウンロードに失敗しました。');
    }
}
