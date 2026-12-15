import { test, expect, type Page } from '@playwright/test';

async function upload(page: Page, csv: string) {
    await page.goto('/');
    await page.setInputFiles('#main-data-file', {
        name: 'survey.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)
    });
    await expect(page.locator('#main-file-info')).toBeVisible();
}

test('missing first values and repeated headings preserve all columns', async ({ page }) => {
    await upload(page, 'group,score,post,single\nA,4,,8\nB,6,5,\nA,3,  ,\nB,7,9,');
    const summary = page.locator('#summary-stats-container');
    await expect(summary.locator('tbody tr')).toHaveCount(4);
    const post = summary.locator('tbody tr').filter({ hasText: 'post' });
    await expect(post.locator('td').nth(2)).toHaveText('50.0%');
    await expect(post.locator('td').nth(3)).toHaveText('7.000');
    await expect(summary).not.toContainText('NaN');
    const parsed = await page.evaluate(() => (window as any).parseTabularText('A\tA\tA_2\n1\t2\t3'));
    expect(parsed.headers).toEqual(['A', 'A_3', 'A_2']);
    expect(Object.values(parsed.data[0])).toEqual(['1', '2', '3']);
});

test('preview pages sort the entire data without changing the summary or interpreting markup', async ({ page }) => {
    const rows = Array.from({length: 205}, (_, i) => (205 - i) + ',<b>text</b>');
    await upload(page, ['score,label', ...rows].join('\n'));
    const preview = page.locator('#dataframe-container');
    await expect(preview.locator('tbody tr')).toHaveCount(100);
    await expect(preview.locator('tbody td').nth(1)).toHaveText('<b>text</b>');
    await page.locator('#data-preview-section .collapsible-header').first().click();
    await preview.locator('[data-column="score"]').click();
    await expect(preview.locator('tbody td').first()).toHaveText('1');
    const next = preview.getByRole('button', { name: '次のページ' });
    await next.click();
    await expect(preview.locator('tbody td').first()).toHaveText('101');
    await next.click();
    await expect(next).toBeDisabled();
    await expect(preview.locator('tbody tr')).toHaveCount(5);
    await expect(page.locator('#summary-stats-container')).toContainText('103.000');
});

test('demo selection confines focus, Escape restores it, and the workspace uses flat surfaces', async ({ page }) => {
    await page.goto('/');
    const opener = page.locator('#load-demo-btn');
    await opener.click();
    await expect(page.locator('#demo-modal :focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el =>
        getComputedStyle(el).backgroundImage.includes('gradient(')).map(el => el.className))).toEqual([]);
});

test('loads plotting once on demand and reuses analysis code on return', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', request => requests.push(request.url()));
    await upload(page, 'score\n1\n2\n3');
    const plots = () => requests.filter(url => url.includes('plotly-'));
    expect(plots()).toHaveLength(0);
    const eda = page.locator('.feature-card[data-analysis="eda"]');
    for (let i = 0; i < 2; i++) {
        await eda.click();
        await expect(page.locator('#eda-summary-stats')).toBeVisible();
        await page.locator('#analysis-header button').first().click();
        await expect(eda).toBeFocused();
    }
    expect(plots()).toHaveLength(1);
    expect(requests.filter(url => url.includes('/analyses/eda.js'))).toHaveLength(1);
});

test('optional local MeCab groups conjugations and retains original text for KWIC', async ({page}) => {
    const dictionary: string[] = [];
    page.on('request', request => {
        if (request.url().includes('libmecab.data')) dictionary.push(request.url());
    });
    await page.goto('/');
    await page.locator('[data-analysis="text_mining"]').click();
    await page.locator('#tm-direct-text').fill('数学を学んだ。\n数学を学ぶ。\n英語を学びたい。');
    expect(dictionary).toHaveLength(0);
    await page.selectOption('#tm-engine', 'mecab');
    await page.click('#run-text-btn');
    await expect(page.locator('.tm-engine-name')).toContainText('MeCab', {timeout: 30000});
    const row = page.locator('#overall-term-table-body tr').filter({hasText: '学ぶ'});
    await expect(row.locator('td').nth(1)).toHaveText('動詞');
    await expect(row.locator('td').nth(2)).toHaveText('3');
    await expect(row.locator('td').nth(3)).toHaveText('3');
    expect(dictionary).toHaveLength(1);
    await row.locator('button').click();
    await expect(page.locator('#kwic-content')).toContainText('学んだ');
});

test('failed dictionary download allows a fast retry and part-of-speech filtering', async ({page}) => {
    await page.route('**/libmecab.data.gz', route => route.abort());
    await page.goto('/');
    await page.locator('[data-analysis="text_mining"]').click();
    await page.fill('#tm-direct-text', '数学 楽しい\n数学 楽しい');
    await page.selectOption('#tm-engine', 'mecab');
    await page.click('#run-text-btn');
    await expect(page.locator('#analysis-results [role=alert]')).toContainText('再試行');
    await page.selectOption('#tm-engine', 'fast');
    await page.locator('.tm-advanced-settings summary').click();
    await page.locator('#tm-pos-filter [value="noun"]').uncheck();
    await page.click('#run-text-btn');
    await expect(page.locator('#overall-term-table-body')).toContainText('楽しい');
    await expect(page.locator('#overall-term-table-body')).not.toContainText('数学');
});
