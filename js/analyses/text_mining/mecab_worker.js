import loadMeCab from '../../lib/mecab/lib/libmecab.js';
import { buildAnalyzedItem } from './helpers.js?v=20261215-review';

async function unpack(name) {
    const url = new URL('../../lib/mecab/lib/libmecab.' + name + '.gz', import.meta.url);
    const response = await fetch(url);
    if (!response.ok) throw new Error('Missing MeCab resource');
    const bytes = new Uint8Array(await response.arrayBuffer());
    // Some static hosts already decompress .gz responses.
    if (bytes[0] !== 31 || bytes[1] !== 139) return bytes.buffer;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
}

async function createTokenizer() {
    const [data, wasmBinary] = await Promise.all([unpack('data'), unpack('wasm')]);
    const lib = await loadMeCab({ wasmBinary, getPreloadedPackage: () => data });
    const tagger = lib.ccall('mecab_new2', 'number', ['string'], ['']);
    if (!tagger) throw new Error('Cannot initialize MeCab');
    return {
        engine: 'mecab',
        analyze(text) {
            const length = lib.lengthBytesUTF8(text);
            const capacity = Math.max(4096, length * 128);
            const buffer = lib._malloc(capacity);
            try {
                const output = lib.ccall('mecab_sparse_tostr3', 'number',
                    ['number', 'string', 'number', 'number', 'number'],
                    [tagger, text, length, buffer, capacity]);
                if (!output) throw new Error('MeCab parsing failed');
                let cursor = 0;
                const tokens = [];
                for (const line of lib.UTF8ToString(output).split('\n')) {
                    const [surface, features] = line.split('\t');
                    if (!features) continue;
                    const [pos, detail, , , , , base] = features.split(',');
                    const start = text.indexOf(surface, cursor);
                    cursor = start + surface.length;
                    tokens.push({ surface_form: surface, basic_form: base, pos, pos_detail_1: detail, start });
                }
                return tokens;
            } finally {
                lib._free(buffer);
            }
        }
    };
}

self.onmessage = async ({data: {rows, options}}) => {
    try {
        const tokenizer = await createTokenizer();
        const items = [];
        for (const row of rows) {
            items.push(buildAnalyzedItem(row, tokenizer, options));
            if (items.length % 50 === 0) self.postMessage({progress: items.length});
        }
        self.postMessage({items});
    } catch {
        self.postMessage({failed: true});
    }
};
