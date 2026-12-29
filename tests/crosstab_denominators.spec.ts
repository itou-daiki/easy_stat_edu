import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const survey = [
    '伝票,会場,予約',
    ...['済','済','済','なし','なし','なし','なし','なし'].map((v,i) => `k${i},東,${v}`),
    '', // empty source row 10 must not renumber later records
    ...['済','済','済','なし','なし','','無回答','無回答','無回答'].map((v,i) => `m${i},西,${v}`),
    'u1,,済', 'u2,,'
].join('\n');

async function upload(page: Page, csv = survey) {
    await page.goto('/');
    await page.locator('#main-data-file:enabled').setInputFiles({
        name: 'survey.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)
    });
    await page.waitForSelector('#summary-stats-container table', { state: 'attached' });
}

async function guided(page: Page, group: string, answer: string) {
    await page.check('[name=guided-purpose][value=proportion]');
    await page.selectOption('#guided-rowVar', group);
    await page.selectOption('#guided-colVar', answer);
}

test.describe('first survey', () => {
    test.use({storageState: {cookies: [], origins: []}});

    test('guided check, Fisher and reported percentages use the same 13 responses', async ({ page }) => {
        await upload(page);
        await guided(page, '会場', '予約');
        await expect(page.locator('#guided-sample')).toContainText('19行中13行（除外6行）');
        await page.click('#guided-run-btn');
        await expect(page.locator('.guided-decision')).toContainText('4個中4個');
        await expect(page.locator('#fisher-results')).toContainText('0.5921');
        await expect(page.locator('#fisher-results .denominator-description')).toContainText('会場');
        await expect(page.locator('#fisher-apa-table')).toContainText('3 (60.0%)');
        await expect(page.locator('#fisher-apa-table')).toContainText('3 (37.5%)');
        await expect(page.locator('.excluded-source-rows li')).toHaveCount(6);
        await page.click('.excluded-source-rows summary');
        await page.click('#ai-assist-toggle');
        await page.locator('.ai-context-settings > summary').click();
        await page.click('#ai-preview-context-btn');
        const preview = JSON.parse(await page.locator('#ai-context-preview-json').innerText());
        expect(preview.analysisResults).toContain('19行中13行');
        expect(preview.analysisResults).not.toMatch(/16行目|元の表の行番号/);
        expect(preview.dataPreview).toEqual([]);
        await page.click('#ai-assist-close');
        await page.check('#include-nonresponse');
        await expect(page.locator('#analysis-results')).toBeHidden();
        await expect(page.locator('.guided-decision')).toHaveCount(0);
        await page.click('#run-fisher-btn');
        await expect(page.locator('#fisher-results')).toContainText('0.2005');
    });

    test('nonresponse can be an explicit category in the guided route', async ({ page }) => {
        await upload(page);
        await guided(page, '会場', '予約');
        await page.check('#guided-include-nonresponse');
        await page.selectOption('#guided-rowVar', '予約');
        await page.selectOption('#guided-colVar', '会場');
        await expect(page.locator('#guided-include-nonresponse')).toBeChecked();
        await expect(page.locator('#guided-sample')).toContainText('19行中16行');
        await page.click('#guided-run-btn');
        await expect(page.locator('.guided-decision')).toContainText('6個中6個');
        await expect(page.locator('#include-nonresponse')).toBeChecked();
        await expect(page.locator('#fisher-results')).toContainText('0.2005');
        await expect(page.locator('#fisher-apa-table')).toContainText('無回答');
    });

    test('the ten missing records are not non-users or part of the denominator', async ({page}) => {
        const block = (row: string, n: number) => Array(n).fill(row);
        await upload(page, ['班,利用', ...block('A,あり',8), ...block('A,なし',12),
            ...block('B,あり',7), ...block('B,なし',8), ...block('B,',10)].join('\n'));
        await guided(page, '班', '利用');
        await expect(page.locator('#guided-sample')).toContainText('45行中35行');
        await page.click('#guided-run-btn');
        await expect(page.locator('#chi-apa-table')).toContainText('7 (46.7%)');
        await expect(page.locator('#chi-apa-table')).toContainText('8 (40.0%)');
        await expect(page.locator('#chi-results .denominator-limit')).toContainText('全員');
        await expect(page.locator('#chi-results .denominator-description')).toContainText('班');
        await expect(page.locator('.response-rates').filter({hasText: 'あり'}))
            .toContainText(/A 40.0% \(8\/20\).*B 46.7% \(7\/15\)/);
        await expect(page.locator('.excluded-source-rows li')).toHaveCount(10);
    });
});

test('swapping axes preserves the group rates, explicitly changes the other bases and clears stale results', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await upload(page);
    await page.click('.feature-card[data-analysis=cross_tabulation]');
    for (const reverse of [false, true]) {
        await page.selectOption('#crosstab-row-var', reverse ? '予約' : '会場');
        await expect(page.locator('#crosstab-results table')).toHaveCount(0);
        await page.selectOption('#crosstab-col-var', reverse ? '会場' : '予約');
        await page.click('#run-crosstab-btn');
        const root = page.locator('#crosstab-results');
        await expect(root.locator('.crosstab-values')).not.toContainText('無回答');
        const mode = reverse ? 'col-pct' : 'row-pct';
        await page.locator('#crosstab-mode-' + mode).press('Enter');
        await expect(page.locator('#crosstab-mode-' + mode)).toBeFocused();
        await expect(root.locator('[aria-pressed=true][id^=crosstab-mode-]')).toHaveCount(1);
        const table = root.locator('.crosstab-values');
        expect(await table.evaluate(el => el.clientWidth <= el.parentElement!.clientWidth + 1)).toBe(true);
        await expect(root.locator('.denominator-description')).toContainText('会場');
        await expect(root.locator('[data-fraction="3 / 5"]')).toHaveText('60.0%');
        await expect(root.locator('[data-fraction="3 / 8"]')).toHaveText('37.5%');
        await expect(root.locator('[data-fraction="6 / 13"]')).toHaveText('46.2%');
        await expect(root.locator('.denominator-limit')).toContainText('全員');
        const trace = root.locator('.excluded-source-rows');
        await trace.locator('summary').click();
        const reasons = await trace.locator('li').allTextContents();
        expect(reasons.map(s => s.match(/(\d+)行目/)?.[1])).toEqual(['16','17','18','19','20','21']);
        expect(reasons[0]).toMatch(/予約.*空欄/);
        expect(reasons[1]).toMatch(/予約.*無回答/);
        expect(reasons[4]).toMatch(/会場.*空欄/);
        expect(reasons[5]).toMatch(/会場.*空欄/);
        expect(reasons[5]).toMatch(/予約.*空欄/);
        const values = await root.locator('#crosstab-heatmap').evaluate((el: any) => el.data[0].z);
        expect(values).toEqual(reverse ? [[40,62.5],[60,37.5]] : [[40,60],[62.5,37.5]]);
        const details = page.locator('[data-result-beginner-explanation=cross_tabulation] .result-beginner-summary-list');
        await expect(details).toContainText('「会場」ごとの件数を分母');
        const download = page.waitForEvent('download');
        await page.click('#crosstab-download-btn');
        const csv = await readFile(await (await download).path(), 'utf8');
        expect(csv).toContain('西 (n=5)');
        expect(csv).toContain('東 (n=8)');
        expect(csv).toContain('60.0%');
        expect(csv).not.toContain('16行目');
        await page.click('#crosstab-mode-' + (reverse ? 'row-pct' : 'col-pct'));
        await expect(root.locator('[data-fraction="3 / 6"]')).toHaveText(['50.0%','50.0%']);
        await expect(root.locator('.denominator-description')).toContainText('予約');
        await expect(details).toContainText('「予約」ごとの件数を分母');
        await page.click('#crosstab-mode-total-pct');
        await expect(root.locator('[data-fraction="3 / 13"]')).toHaveText(['23.1%','23.1%']);
        await expect(root.locator('.denominator-description')).toContainText('13');
    }
    await page.check('#include-nonresponse');
    await expect(page.locator('#crosstab-results table')).toHaveCount(0);
    await page.click('#run-crosstab-btn');
    await expect(page.locator('.crosstab-values')).toContainText('無回答');
    await expect(page.locator('.excluded-source-rows li')).toHaveCount(3);
    await page.selectOption('#crosstab-row-var', '会場');
    await page.selectOption('#crosstab-col-var', '予約');
    await expect(page.locator('#include-nonresponse')).toBeChecked();
    await page.click('#run-crosstab-btn');
    await page.click('#crosstab-mode-row-pct');
    await expect(page.locator('[data-fraction="3 / 8"]')).toHaveCount(3);
    await expect(page.locator('.excluded-source-rows li')).toHaveCount(3);
});

test('Excel row offsets and empty rows survive import, retry and recovery from an empty table', async ({page}) => {
    await page.goto('/');
    await page.waitForSelector('#main-data-file:enabled', { state: 'attached' });
    const bytes = await page.evaluate(() => {
        const X = (window as any).XLSX;
        const workbook = X.utils.book_new();
        const sheet = X.utils.aoa_to_sheet([
            [], [], ['地区','貸出'], ['南','無回答'], [], ['北','未回答'], ['北',null], ['南','無回答']
        ]);
        sheet['!ref'] = 'A3:B8';
        X.utils.book_append_sheet(workbook, sheet, '貸出');
        return X.write(workbook, {bookType:'xlsx', type:'base64'});
    });
    await page.locator('#main-data-file').setInputFiles({
        name: 'loan.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(bytes, 'base64')
    });
    await page.click('.feature-card[data-analysis=cross_tabulation]');
    await page.selectOption('#crosstab-row-var','地区');
    await page.selectOption('#crosstab-col-var','貸出');
    for (let i = 0; i < 2; i++) {
        await page.click('#run-crosstab-btn');
        await expect(page.locator('.excluded-source-rows li')).toHaveText([/4行目/, /6行目/, /7行目/, /8行目/]);
        await expect(page.locator('.crosstab-values')).toHaveCount(0);
    }
    await page.check('#include-nonresponse');
    await page.click('#run-crosstab-btn');
    await expect(page.locator('.denominator-description')).toContainText('4行中3行');
    await expect(page.locator('.excluded-source-rows li')).toHaveText([/7行目/]);
});

test('zero, unknown and negative answers are categories, groups with no responses have no rate', async ({page}) => {
    await upload(page, '組,回答\nA,0\nB,なし\nA,不明\nA,99\nC, 未回答 \nC,\nB,なし');
    await page.click('.feature-card[data-analysis=cross_tabulation]');
    await page.selectOption('#crosstab-row-var', '組');
    await page.selectOption('#crosstab-col-var', '回答');
    await page.click('#run-crosstab-btn');
    await page.click('#crosstab-mode-row-pct');
    await expect(page.locator('.crosstab-values')).toContainText('A (n=3)');
    await expect(page.locator('.crosstab-values')).toContainText('B (n=2)');
    await expect(page.locator('.crosstab-values')).not.toContainText('C (n=');
    await expect(page.locator('.denominator-info')).toContainText(/C.*算出できません/);
    await expect(page.locator('.excluded-source-rows li')).toHaveCount(2);
});
