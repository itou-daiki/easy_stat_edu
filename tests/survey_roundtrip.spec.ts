import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const first = '氏名,ID,春,固定\n空,P1,50,50\n花,P2,62,62\n空,P3,75,75\n雨,P4,64,64\n風,P5,58,58\n月,P6,70,70\n星,P7,91,91\n山,P8,,\n森,P9,55,55\n水,,20,20';
const second = '氏名,ID,秋\n星,P7,94\n空,P1,53\n風,P5,59\n花,P2,67\n空,P3,77\n月,P6,74\n森,P9,無回答\n雪,P10,41\n山,P8,40\n川,,67';
const survey = '組,距離（m）,距離（mm）,時間（秒）,余り,感想\n青,1,1000,40,9,水が好き\n青,2,2000,45,5,無回答\n青,3,3000,35,3,水を調べた\n赤,4,4000,50,1,未回答\n赤,5,5000,57,7,山が好き\n赤,6,6000,53,2,\n,100,100000,,9,山と川\n赤,,,62,0,森と川';
const csv = (v: string) => ({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from(v)});
const choose = (p:Page, field:string, value:string) => p.check(`[name=guided-${field}][value="${value}"]`);
const pick = (p:Page, v:string) => p.check(`[data-guided-paired="${v}"]`);
const change = (p:Page, v:string) => p.check(`[data-guided-multi=relationVars][value="${v}"]`);

test.use({ storageState:{cookies:[],origins:[]} });
test.beforeEach(async ({page})=>{
    await page.goto('/');
    await expect(page.locator('#main-data-file')).toBeEnabled();
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
        value:{writeText:async (v:string)=>{(window as any).captured=v;}}}));
});
async function upload(p:Page, text:string) {
    await p.locator('#main-data-file').setInputFiles(csv(text));
    await expect(p.locator('#summary-stats-container table')).toBeAttached();
}
async function openMerge(p:Page,a:string,b:string) {
    await p.click('[data-ui-mode=all]');
    await p.locator('.feature-card[data-analysis=data_merge]').press('Enter');
    const file = p.waitForEvent('filechooser');
    await p.locator('#merge-upload1').press('Enter');
    await (await file).setFiles(csv(a));
    await expect(p.locator('#merge-preview1 table')).toBeVisible();
    await p.locator('#merge-file2-input').setInputFiles(csv(b));
    await p.waitForSelector('#merge-key-column');
}
async function pair(p:Page,a:string,b:string) {
    await choose(p,'purpose','compare');
    await choose(p,'design','paired');
    await pick(p,a); await pick(p,b);
    await p.locator('#guided-run-btn').press('Enter');
    await p.waitForSelector('.guided-decision');
}
async function preview(p:Page) {
    await p.click('#ai-assist-toggle');
    const details=p.locator('.ai-context-settings');
    if(!await details.evaluate((el:any)=>el.open)) await details.locator('summary').click();
    await p.click('#ai-preview-context-btn');
    const text=await p.innerText('#ai-context-preview-json');
    await p.click('#ai-copy-context-btn');
    const copy=await p.evaluate(()=>(window as any).captured);
    expect(copy).toContain(JSON.parse(text).selectedVariables[0]);
    expect(copy).not.toContain('ファイル1の行');
    expect(copy).not.toContain('ファイル1 2行目');
    await p.click('#ai-assist-close');
    return JSON.parse(text);
}
async function download(p:Page,selector:string) {
    const event=p.waitForEvent('download');
    await p.click(selector);
    return (await readFile(await (await event).path(),'utf8')).replace(/^\uFEFF/,'');
}

test('同名・両側の重複は組の水増し前に止まる。訂正後は元の2票の行で照合', async ({page:p})=>{
    await openMerge(p,first,second+'\n花, P2 ,99');
    expect(await p.inputValue('#merge-key-column')).toBe('ID');
    await expect(p.locator('#merge-upload1')).toHaveAttribute('tabindex','0');
    await p.selectOption('#merge-key-column','氏名');
    await p.click('#run-merge-btn');
    await expect(p.locator('#merge-download-btn')).toBeHidden();
    await expect(p.locator('#merge-check')).toContainText('1対1');
    await p.selectOption('#merge-key-column','ID');
    await p.click('#run-merge-btn');
    await expect(p.locator('#merge-check')).toContainText('5・12行目');
    await expect(p.locator('#merge-result tbody tr')).toHaveCount(0);
    await expect(p.locator('#ai-copy-context-btn')).toBeDisabled();
    await p.locator('#merge-file2-input').setInputFiles(csv(second));
    await p.waitForSelector('#merge-key-column');
    await p.selectOption('#merge-join-type','outer');
    await p.click('#run-merge-btn');
    await p.selectOption('#merge-format-select','csv');
    const raw=await download(p,'#merge-download-btn');
    expect(raw.split(/\r?\n/)).toHaveLength(13);
    expect(raw).toContain('P9,55,55,無回答');
    await p.locator('#merge-use').press('Enter');
    await p.check('#numeric-nonresponse');
    await p.click('[data-ui-mode=beginner]');
    await pair(p,'春','秋');
    await expect(p.locator('.pair-summary')).toContainText('春 − 秋');
    await expect(p.locator('.pair-summary')).toContainText('−3.00');
    await expect(p.locator('#ttest-paired-apa')).toContainText('0.003');
    await expect(p.locator('#ttest-paired-apa')).toContainText('−3.00');
    const graph=p.locator('#plot-0');
    await expect.poll(()=>graph.evaluate((e:any)=>e.data.flatMap((t:any)=>t.y))).toEqual([406/6,424/6]);
    const editor=p.locator('[data-editor-kind=plotly]').first();
    await editor.locator('summary').click();
    await editor.locator('[data-visualization-input=chart-view]').selectOption('paired');
    await expect.poll(()=>graph.evaluate((e:any)=>e.data[0].y)).toEqual(
        [50,53,null,62,67,null,75,77,null,58,59,null,70,74,null,91,94,null]);
    await p.click('.pair-trace summary');
    const audit=await download(p,'.pair-csv');
    expect(audit).toContain('2,3,50,53,-3,');
    expect(audit).toContain('8,2,91,94,-3,');
    expect(audit.split(/\r?\n/)).toHaveLength(13);
    expect(audit).toContain('無回答');
    expect(audit).toContain('IDが空欄');
    expect(audit).not.toContain('P7');
    const ctx=await preview(p);
    expect(ctx.selectedVariables).toEqual(['春','秋']);
    expect(ctx.summaryStatistics.numeric.map((v:any)=>v.n)).toEqual([6,6]);
    expect(ctx.datasetOverview.summaryStatistics.numeric.find((v:any)=>v.variable==='春').n).toBe(9);
    expect(JSON.stringify(ctx.analysisResultTables)).not.toContain('ファイル1');
    expect(ctx.analysisResults).not.toContain('P7');
    await p.click('[data-guided-alternative]');
    await expect(p.locator('#wilcoxon-apa-table')).toContainText('6 / 6');
    await expect(p.locator('.pair-trace')).toHaveCount(1);
});

test('組削除・差の分散ゼロ・逆順のやり直しで表と図とコピーを更新する', async ({page:p})=>{
    await upload(p,'春,秋,固定\n50,53,50\n62,67,62\n75,77,75\n58,59,58\n70,74,70\n91,94,91');
    await pair(p,'春','秋');
    await p.click('.remove-pair-btn');
    expect(await p.isVisible('#plot-0')).toBe(false);
    await expect(p.locator('.guided-decision,#ttest-paired-apa')).toHaveCount(0);
    for (const [a,b] of [['春','固定'],['秋','春']]) {
        await p.selectOption('#paired-var-pre',a);
        await p.selectOption('#paired-var-post',b);
        await p.click('#add-pair-btn');
        await p.click('#run-paired-btn');
        if(b==='固定'){
            await expect(p.locator('#test-results-section')).toContainText('分散が0');
            await expect(p.locator('#interpretation-content,#plot-0')).toHaveCount(0);
            await expect(p.locator('#ai-copy-context-btn')).toBeDisabled();
            await p.click('.remove-pair-btn');
        }
    }
    await p.click('#ttest-paired-apa_container .copy-table-btn');
    expect(await p.evaluate(()=>(window as any).captured)).toMatch(/秋 → 春.*\+3\.00/);
    const ctx=await preview(p);
    expect(ctx.analysis.rationale.selectionMode).toBe('manual');
    expect(ctx.selectedVariables).toEqual(['秋','春']);
    expect(ctx.analysisResults).not.toContain('固定');
});

test('散布図の単位変更と再選択で n、座標、係数、根拠の列を更新する',async({page:p})=>{
    await upload(p,survey);
    await choose(p,'purpose','relation');
    await change(p,'距離（m）');await change(p,'時間（秒）');
    await p.click('#guided-run-btn');
    await p.waitForSelector('#scatter-matrix.js-plotly-plot');
    await expect(p.locator('#correlation-table')).toContainText('0.750');
    await p.click('#correlation-vars-container .multiselect-remove');
    expect(await p.isVisible('#scatter-matrix')).toBe(false);
    await expect(p.locator('.guided-decision,#corr-apa-table')).toHaveCount(0);
    await p.click('#run-correlation-btn');
    await expect(p.locator('#ai-preview-context-btn')).toBeDisabled();
    await p.click('#correlation-vars-container .multiselect-trigger');
    await p.locator('#correlation-vars-container .multiselect-option').filter({hasText:'距離（mm）'}).click();
    await p.keyboard.press('Escape');
    await p.click('#run-correlation-btn');
    await expect(p.locator('#correlation-table')).toContainText('0.750');
    await expect(p.locator('#correlation-table')).toContainText('n = 6');
    const trace=await p.locator('#scatter-matrix').evaluate((e:any)=>e.data.find((d:any)=>d.mode==='markers'));
    expect([trace.x,trace.y]).toContainEqual([1000,2000,3000,4000,5000,6000]);
    await expect(p.locator('#scatter-matrix .annotation-text').filter({hasText:'n = 7'})).toHaveCount(2);
    await p.click('#corr-apa-table_container .copy-table-btn');
    expect(await p.evaluate(()=>(window as any).captured)).not.toContain('距離（m）');
    const ctx=await preview(p);
    expect(ctx.selectedVariables.sort()).toEqual(['時間（秒）','距離（mm）'].sort());
    expect(ctx.analysis.rationale.variables.vars.sort()).toEqual(ctx.selectedVariables.sort());
    expect(ctx.summaryStatistics.numeric.map((v:any)=>v.n)).toEqual([6,6]);
    await expect(p.locator('[data-editor-kind=plotly]')).toHaveCount(2);
});

test('別集団の列を変えたら直前の比較結果と手法選択を取り下げる',async({page:p})=>{
    await upload(p,survey);
    await choose(p,'purpose','compare');await choose(p,'design','independent');
    await p.selectOption('#guided-groupVar','組');
    await p.check('[data-guided-multi=valueVars][value="距離（m）"]');
    await p.click('#guided-run-btn');
    await expect(p.locator('#test-results-table')).toContainText('3 / 3');
    await p.selectOption('#group-var','余り');
    expect(await p.isVisible('#test-results-table')).toBe(false);
    await expect(p.locator('#plot-0,.guided-decision')).toHaveCount(0);
    await p.click('#run-independent-btn');
    await expect(p.locator('#results-section')).toBeHidden();
});

test('自由記述の未回答は回答数にも語数にも入れず、明示したら元に戻せる',async({page:p})=>{
    await upload(p,survey);
    await p.click('#guided-text');await p.selectOption('#category-var','組');await p.click('#run-text-btn');
    await p.waitForSelector('#tm-response-counts');
    expect(await p.innerText('#tm-response-counts')).toContain('記述あり5件');
    await expect(p.locator('#tm-response-counts')).toContainText('群別集計は4件');
    await expect(p.locator('#tm-response-counts')).toContainText('空欄1件');
    const ctx=await preview(p);
    expect(ctx.selectedVariables).toEqual(['感想','組']);
    expect(ctx.summaryStatistics.text[0].n).toBe(5);
    expect(ctx.summaryStatistics.categorical[0].n).toBe(4);
    await p.check('#tm-include-nonresponse');
    await expect(p.locator('#overall-results')).toHaveCount(0);
    await p.click('#run-text-btn');
    await expect(p.locator('#tm-response-counts')).toContainText('記述あり7件');
    await expect(p.locator('#tm-response-counts')).toContainText('群別集計は6件');
});

test('別原票を内側結合しても、01と1、空行と欠席、差0の扱いを区別できる',async({page:p})=>{
    await p.setViewportSize({width:375,height:812});
    await openMerge(p,'学籍番号,投球前\n01,12\n\n 1,16\n05,24\n06,30\n07,28\n08,15',
        '学籍番号,投球後\n06,27\n1,16\n05,19\n07,30\n02,21\n01,11');
    await p.click('#run-merge-btn');
    await p.click('#merge-use');
    await p.click('[data-ui-mode=beginner]');
    await pair(p,'投球前','投球後');
    await expect(p.locator('.pair-summary')).toContainText('5組を使用・2件を除外');
    await expect(p.locator('.pair-summary')).toContainText('+1.40');
    await p.locator('.pair-trace summary').press('Enter');
    const out=await download(p,'.pair-csv');
    expect(out).toContain('2,7,12,11,1,使用');
    expect(out).toContain('4,3,16,16,0,使用');
    expect(out).toContain('8,,,,,ファイル2に該当なし');
    expect(out).toContain(',6,,,,ファイル1に該当なし');
    expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await p.click('[data-guided-alternative]');
    await p.click('.pair-trace summary');
    await expect(p.locator('.pair-trace')).toContainText('差0・順位から除外');
    await expect(p.locator('#wilcoxon-apa-table')).toContainText('5 / 4');
});

test('読込み直した1表でもIDの重複を見つけ、数値化の解除で元の記号を保つ',async({page:p})=>{
    await upload(p,'ID,前,後\nJ1,10,7\nJ2,30,35\nJ1,15,未回答\nJ3,9,8');
    await p.check('#numeric-nonresponse');
    await p.uncheck('#numeric-nonresponse');
    await expect(p.locator('#dataframe-container')).toContainText('未回答');
    await p.check('#numeric-nonresponse');
    await choose(p,'purpose','compare');
    await choose(p,'design','paired');
    await pick(p,'前');await pick(p,'後');
    await expect(p.locator('#guided-panel')).toContainText('2行目と4行目');
    await expect(p.locator('#guided-run-btn')).toBeDisabled();
});
