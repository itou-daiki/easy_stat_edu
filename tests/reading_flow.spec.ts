import { test, expect, type Page } from '@playwright/test';

test.use({storageState:{cookies:[],origins:[]}});
test.beforeEach(async ({page})=>{
    await page.goto('/');
    await expect(page.locator('#main-upload-btn')).toBeEnabled();
});

async function upload(page: Page, data: string) {
    await page.setInputFiles('#main-data-file',{name:'survey.csv',mimeType:'text/csv',buffer:Buffer.from(data)});
    await expect(page.locator('#main-file-info')).toContainText('survey.csv');
}

test('デモで測定の前後を選択し、行と検定を行き来して日英で選び直す',async ({page:p})=>{
    const errors: string[] = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.locator('#load-demo-btn').press('Enter');
    await p.locator('#shot-example').press('Enter');
    await expect(p.locator('.reading')).toContainText('練習前');
    await expect(p.locator('.reading')).toContainText('16組');
    await expect(p.locator('.reading [data-point]')).toHaveCount(16);
    await expect(p.locator('.reading-means dd')).toHaveText(['9.44','12.13']);
    await expect(p.locator('.reading-stat dd')).toHaveText('−2.69');
    await expect(p.locator('#ai-current-sample')).toContainText('16組を使用 · 2件を除外');
    for (const width of [390,320,1280]) {
        await p.setViewportSize({width,height:844});
        await expect.poll(() => p.locator('.reading-plot').evaluate(el =>
            Number(el.querySelector('svg')?.getAttribute('width')) === el.clientWidth)).toBe(true);
        expect(await p.locator('.reading [data-edit]').evaluate(el=>el.clientHeight)).toBeLessThanOrEqual(48);
    }
    expect(errors).toEqual([]);
    await p.locator('.reading [data-source]').press('Enter');
    await expect(p.locator('.pair-trace')).toHaveAttribute('open','');
    await expect(p.locator('.pair-trace li')).toHaveCount(18);
    await p.locator('[data-return-chart]').first().press('Enter');
    await expect(p.locator('.reading')).toBeInViewport();
    await p.click('[data-locale=en]');
    await expect(p.locator('.reading')).toContainText('16 pairs');
    await p.click('.reading [data-edit]');
    await expect(p.locator('[data-guided-paired]:checked').first()).toBeFocused();
    await expect(p.locator('[data-guided-paired]:checked')).toHaveCount(2);
    await p.locator('#guided-run-btn').press('Enter');
    await expect(p.locator('.reading')).toContainText('16 pairs');
    await p.click('.remove-pair-btn');
    await expect(p.locator('.reading')).toHaveCount(0);
});

test('持込の長い列名で単位と対象行を確認し、相関の種類と入力を変更する',async({page:p})=>{
    const x='図書委員が記録した放課後の図書室の平均利用時間（分）';
    const y='一週間に自宅で読んだ本のページ数（ページ）';
    await upload(p,[x+','+y,'10,20','30,12','22,','12,15','50,50','34,25',',33'].join('\n'));
    await p.check('[name=guided-purpose][value=relation]');
    for(const name of [x,y]) await p.check('[data-guided-multi=relationVars][value="'+name+'"]');
    await p.click('#guided-run-btn');
    const view=p.locator('.reading');
    await expect(view.locator('[data-point]')).toHaveCount(5);
    await expect(view).toContainText(y);
    await expect(view).toContainText(x);
    await expect(view).toContainText('因果');
    await p.locator('.reading [data-source]').press('Enter');
    await expect(p.locator('.reading-rows')).toContainText('4');
    await p.keyboard.press('Escape');
    await p.check('[name=correlation-method][value=spearman]');
    await expect(view).toContainText('スピアマン');
    await expect(p.locator('#ai-current-sample')).toContainText('スピアマンの順位相関 · 5件を使用 · 2件を除外');
    await expect(p.locator('#correlation-heatmap-key li')).toHaveText([x,y]);
    await expect(p.locator('#scatter-matrix-key li')).toHaveText([x,y]);
    await p.click('#correlation-vars-container .multiselect-remove');
    await expect(view).toHaveCount(0);
    await expect(p.locator('.plot-key')).toHaveCount(0);
    await expect(p.locator('#ai-current-sample')).toBeEmpty();
});

for (const width of [390,320]) test('入力の再開・ヘッダー・狭幅のラベル '+width,async({page:p})=>{
    await p.setViewportSize({width,height:844});
    await p.locator('#data-source-file-tab').press('ArrowRight');
    await expect(p.locator('#paste-input-panel')).toBeVisible();
    await p.locator('#data-source-paste-tab').press('ArrowLeft');
    await p.click('#load-demo-btn');
    await p.click('[data-demo="hs_ttest_demo.csv"]');
    await expect(p.locator('#demo-question')).toBeInViewport();
    await p.click('#demo-question');
    await expect(p.locator('[data-guided-paired]:checked').first()).toBeFocused();
    await p.click('#guided-run-btn');
    await expect(p.locator('.reading')).toBeVisible();
    await expect(p.locator('.reading')).toContainText('40組');
    expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

test('同名の持込表とデモを区別し、長い列名の末尾の単位まで残す', async ({page:p})=>{
    await p.setViewportSize({width:390,height:844});
    const a = '紙飛行機の最初の飛行距離（m）', b = '折り方を変えた後の飛行距離（m）';
    const data = [a+','+b,'3.5,4.1','4.4,5.2','3.6,4.2','4.2,5.5','6,5.7','7,','6.1,7.8',
        '5.5,6.3',',8.3','4.9,5.3','3.9,4.9','4.3,5.4'].join('\n');
    await p.setInputFiles('#main-data-file',{name:'hs_ttest_demo.csv',mimeType:'text/csv',buffer:Buffer.from(data)});
    await expect(p.locator('#main-file-info')).toContainText('hs_ttest_demo.csv');
    await expect(p.locator('#demo-question')).toBeHidden();
    await p.check('[name=guided-purpose][value=compare]');
    await p.check('[name=guided-design][value=paired]');
    for(const name of [a,b]) await p.check('[data-guided-paired="'+name+'"]');
    await p.click('#guided-run-btn');
    await expect(p.locator('.reading [data-point]')).toHaveCount(10);
    await expect(p.locator('.reading-stat dd')).toHaveText('−0.80');
    await expect(p.locator('#plot-0 .xtick text')).toHaveText([a,b]);
    await expect(p.locator('.reading-plot')).toBeInViewport();
});
