
import { test, expect } from '@playwright/test';
import { loadParamsFromConfig, navigateToFeature, uploadFile, selectStandardOption, selectVariables } from './utils/test-helpers';

test.describe('Regression Analysis Verification', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
        await uploadFile(page, 'datasets/demo_all_analysis.csv');
    });

    test('should run Simple Regression successfully', async ({ page }) => {
        await navigateToFeature(page, 'regression_simple');
        await expect(page.locator('.regression-container')).toBeVisible();

        // Simple Regression uses single selects
        await selectStandardOption(page, '#dependent-var', '数学', 'label');
        await selectStandardOption(page, '#independent-var', '英語', 'label');

        await page.click('#run-simple-regression-btn');

        await expect(page.locator('#regression-results')).toBeVisible({ timeout: 30000 });
        const textContent = await page.locator('#regression-results').textContent();
        expect(textContent).toContain('回帰式');
        expect(textContent).toContain('決定係数');

        await expect(page.locator('#regression-plot')).toBeVisible();
        // Note: Plot container ID might vary, usually it's dynamic or inside results
    });

    test('should run Multiple Regression successfully', async ({ page }) => {
        await navigateToFeature(page, 'regression_multiple');

        // Dependent variable (Math) explicitly in dependent container
        const depContainer = page.locator('#dependent-var-container');
        await depContainer.locator('.multiselect-input').click();
        await depContainer.locator('.multiselect-option').filter({ hasText: '数学' }).click();

        // Close the dependent dropdown by clicking outside
        await page.click('body', { position: { x: 0, y: 0 } });
        await page.waitForTimeout(200);

        // Independent vars (English, Science) explicitly in independent container
        const indepContainer = page.locator('#independent-vars-container');
        await indepContainer.locator('.multiselect-input').click();
        await page.waitForTimeout(100);
        await indepContainer.locator('.multiselect-option').filter({ hasText: '英語' }).click();
        await indepContainer.locator('.multiselect-option').filter({ hasText: '理科' }).click();

        // Close the independent dropdown by clicking outside
        await page.click('body', { position: { x: 0, y: 0 } });
        await page.waitForTimeout(200);

        await page.click('#run-multiple-regression-btn');

        await expect(page.locator('#regression-results')).toBeVisible({ timeout: 30000 });
        const textContent = await page.locator('#regression-results').textContent();
        expect(textContent).toContain('非標準化係数');
        expect(textContent).toContain('調整済み R²');
    });

    test('should guard zero-variance variables before rendering NaN', async ({ page }) => {
        const response = await page.goto('/js/analyses/regression_simple.js');
        const source = await response!.text();
        expect(source).toContain('説明変数「${xVar}」の分散が0です');
        expect(source).toContain('目的変数「${yVar}」の分散が0です');
        expect(source).not.toContain("throw new Error('説明変数の分散が0");
    });
});

test('単回帰の式と傾きの説明が選んだ列、符号、表示言語に対応する', async ({ page }) => {
    await page.goto('/');
    await page.locator('#main-data-file').setInputFiles({
        name: 'slope.csv', mimeType: 'text/csv',
        buffer: Buffer.from('時間,得点,残数\n1,4,11\n2,6,9\n3,7,8\n4,10,5\n5,12,3')
    });
    await expect(page.locator('#go-to-analysis')).toBeVisible();
    await navigateToFeature(page, 'regression_simple');
    await page.selectOption('#independent-var', { label: '時間' });
    for (const [outcome, change] of [['得点', '増えます'], ['残数', '減ります']]) {
        await page.selectOption('#dependent-var', { label: outcome });
        await page.click('#run-simple-regression-btn');
        const results = page.locator('#regression-results');
        await expect(results).toContainText('x は「時間」');
        await expect(results).toContainText(`y は「${outcome}」の予測値`);
        await expect(results).toContainText(`2${change}`);
        await expect(results).not.toContainText('ほかの説明変数');
    }
    await page.locator('button[data-locale=en]').first().click();
    await expect(page.locator('#regression-results')).toContainText('decreases by 2');
    await expect(page.locator('#regression-results')).not.toContainText('Holding the other');
});
