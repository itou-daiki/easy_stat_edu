import { test, expect } from '@playwright/test';
import {
    buildTermPrompt, exportableTerms, readTermGroups
} from '../../js/analyses/text_mining/term_exchange.js';

test('the request is limited to reviewed vocabulary, never examples or group metadata', () => {
    const info = { count: 1, documents: new Set([42]), examples: [{ original: '非公開の回答' }] };
    const index = new Map([
        ['学習', info], ['勉強', {...info, count: 3}], ['名前候補', {...info, proper: true}],
        ['example@example.org', info], ['09012345678', info], ['s20261215', info], ['学修', info]
    ]);
    const words = exportableTerms(index, [['学習','学修']]);
    expect(words).toEqual(['勉強', '学習']);
    for (const lang of ['ja','en']) {
        const prompt = buildTermPrompt(words, lang);
        expect(prompt).toContain(JSON.stringify(words));
        expect(prompt).not.toMatch(/非公開|名前候補|090123|example@|学修|20261215/);
        expect(prompt).toContain('JSON');
    }
});

test('only exact, distinct groups survive validation, including fenced ChatGPT replies', () => {
    const words = ['pc','パソコン','端末','スマホ','スマートフォン','携帯','教材','教科書'];
    const raw = [['ＰＣ','パソコン'],['携帯','スマホ','スマートフォン'],['教材','教科書']];
    const read = (rows:unknown) => readTermGroups(JSON.stringify(rows), words, [['教材','教科書']]);
    const fenced = '候補です。\n```json\n' + JSON.stringify(raw) + '\n```\n以上です。';
    const result = readTermGroups(fenced, words, [['教材','教科書']]);
    expect(result.groups).toEqual([['pc','パソコン'],raw[1]]);
    expect(result.rejected).toEqual([{row:3,reason:'separate'}]);
    expect(read([['pc','パソコン'],['端末','pc'],raw[1]]).groups).toEqual([raw[1]]);
    expect(read([['pc','PC'],['スマホ','未知語'], ['pc'], [1,'pc'], null]).groups).toEqual([]);
    expect(read([]).groups).toEqual([]);
    expect(readTermGroups(fenced + '\n' + fenced, words, []).error).toBe('format');
    for (const v of ['no json','{}','["pc", "パソコン"]','<img src=x onerror=alert(1)>','x'.repeat(100001)]) {
        expect(readTermGroups(v, words, []).error).toBeTruthy();
    }
    for (let mask = 0; mask < 64; mask++) {
        const pairs = Array.from({length:3}, (_,i) => [words[i], words[4 + ((mask >> (2*i)) & 3)]]);
        const accepted = read(pairs).groups.flat();
        expect(new Set(accepted).size).toBe(accepted.length);
        expect(accepted.every(word => words.includes(word))).toBe(true);
    }
});
