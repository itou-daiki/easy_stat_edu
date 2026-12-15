// These are prompts for review, not automatic replacements.
const examples = {
    '表記の違い': [
        ['友達', '友だち', 'ともだち'], ['子ども', '子供', 'こども'],
        ['取り組み', '取組', '取組み'], ['取り組む', '取組む'],
        ['分かる', 'わかる', '解る'], ['分かりやすい', 'わかりやすい'],
        ['良い', 'よい', 'いい'], ['面白い', 'おもしろい'], ['嬉しい', 'うれしい'],
        ['楽しい', 'たのしい'], ['難しい', 'むずかしい'], ['頑張る', 'がんばる'],
        ['頑張り', 'がんばり'], ['気付く', '気づく'], ['気付き', '気づき'],
        ['みんな', '皆'], ['色々', 'いろいろ'], ['沢山', 'たくさん']
    ],
    '略称の候補': [
        ['部活動', '部活'], ['スマートフォン', 'スマホ', 'スマフォ'],
        ['パソコン', 'pc', 'パーソナルコンピュータ', 'パーソナルコンピューター'],
        ['インターネット', 'ネット'], ['人工知能', 'ai'], ['情報通信技術', 'ict'],
        ['アルバイト', 'バイト'], ['英語検定', '英検'], ['高校', '高等学校'],
        ['大学入学共通テスト', '共通テスト'], ['アプリケーション', 'アプリ'],
        ['プレゼンテーション', 'プレゼン']
    ],
    '言い換えの候補': [
        ['学習', '勉強'], ['先生', '教師', '教員'], ['友人', '友達', '友だち', 'ともだち'],
        ['協力', '連携'], ['目標', 'ゴール'], ['クラス', '学級'],
        ['テスト', '試験'], ['授業', '講義'], ['利用', '使用', '活用'],
        ['話し合い', '議論', 'ディスカッション'], ['教科', '科目']
    ]
};

export function indexTerms(items) {
    const index = new Map();
    for (const item of items) {
        for (const sentence of item.sentences) {
            for (const {term, pos, posDetail} of sentence.tokens) {
                if (!index.has(term)) index.set(term, { count: 0, documents: new Set(), examples: [] });
                const info = index.get(term);
                if (pos === 'proper_noun' || posDetail === '固有名詞') info.proper = true;
                info.count++;
                info.documents.add(item.id);
                if (info.examples.length < 2 && !info.examples.includes(sentence)) info.examples.push(sentence);
            }
        }
    }
    return index;
}

export function findSplitTerms(items, index, settings) {
    if (!settings.pos.has('noun')) return [];
    const excluded = new Set([...settings.stopWords, ...settings.forceTerms].map(word => word.normalize('NFKC').toLowerCase()));
    const missing = new Map();
    // Only suggest a compound if its parts were actually extracted side by side.
    const candidates = examples['略称の候補'].flat().filter(word =>
        !index.has(word) && !excluded.has(word) && word.length >= 3);
    if (!candidates.length) return [];
    const prefixes = new Set(candidates.map(word => word[0]));
    const targets = new Set(candidates);
    const maxLength = Math.max(...candidates.map(word => word.length));
    for (const item of items) {
        for (const {tokens} of item.sentences) {
            tokens.forEach((token, i) => {
                if (!prefixes.has(token.surface[0])) return;
                let word = token.surface;
                for (let j = i + 1; j < tokens.length && word.length < maxLength; j++) {
                    if (token.start + word.length !== tokens[j].start) break;
                    word += tokens[j].surface;
                    if (targets.has(word)) missing.set(word, tokens.slice(i, j + 1).map(t => t.surface));
                }
            });
        }
    }
    return [...missing].filter(([word]) => examples['略称の候補'].some(set =>
        set.includes(word) && set.some(other => other !== word && (index.has(other) || missing.has(other)))));
}

export function suggestPairs(index) {
    const pairs = new Map();
    function compare(words, reason) {
        const present = words.filter(word => index.has(word));
        present.forEach((word, i) => {
            for (const other of present.slice(i + 1)) {
                const key = JSON.stringify([word, other].sort());
                if (pairs.has(key)) continue;
                const count = index.get(word).count + index.get(other).count;
                pairs.set(key, {key, terms: [word, other], reason, count});
            }
        });
    }
    for (const [reason, sets] of Object.entries(examples)) {
        for (const set of sets) compare(set, reason);
    }
    // Bucket spellings instead of comparing every pair of distinct words in the corpus.
    const spellings = new Map();
    for (const term of index.keys()) {
        if (term.length < 2 || !/[ァ-ヶぁ-ゖ]/u.test(term)) continue;
        const key = term.replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0) - 96))
            .replace(/([ぁ-ゖ])ー$/u, '$1');
        if (!spellings.has(key)) spellings.set(key, []);
        spellings.get(key).push(term);
    }
    for (const set of spellings.values()) {
        if (set.length > 1) compare(set.slice(0, 8), '表記の違い');
    }
    return [...pairs.values()].sort((a, b) => b.count - a.count);
}

// Labels change only after tokenization and filtering. Keep all occurrences for TF,
// and let downstream metrics recompute DF and co-occurrence from the merged terms.
export function groupTerms(items, groups) {
    if (!groups.length) return items;
    const labels = new Map();
    for (const [label, ...others] of groups) {
        for (const word of others) labels.set(word, label);
    }
    return items.map(item => {
        const sentences = item.sentences.map(sentence => {
            const tokens = sentence.tokens.map(token => labels.has(token.term)
                ? { ...token, term: labels.get(token.term) } : token);
            return { ...sentence, tokens, terms: tokens.map(t => t.term) };
        });
        return { ...item, sentences, tokens: sentences.flatMap(s => s.tokens), terms: sentences.flatMap(s => s.terms) };
    });
}
