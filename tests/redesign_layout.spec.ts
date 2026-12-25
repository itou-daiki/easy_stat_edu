import { test, expect } from '@playwright/test';
import { navigateToFeature, uploadFile, selectStandardOption, selectVariables } from './utils/test-helpers';

/**
 * デザイン刷新（docs/redesign/DESIGN.md）のレイアウト上の約束を確認する。
 * - 共通ヘッダーは PC で 100〜150px、スマホでは200px以内に
 * - 375px 幅でページ全体が横スクロールしない
 * - キーボード操作時にフォーカス輪郭が見える
 */

async function boot(page) {
    await page.goto('/');
    await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
}

test.describe('Redesign layout', () => {
    test('shared header stays compact on desktop and mobile', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await boot(page);
        const desktop = await page.locator('.app-bar').evaluate(el => el.getBoundingClientRect().height);
        expect(desktop).toBeGreaterThanOrEqual(100);
        expect(desktop).toBeLessThanOrEqual(150);

        await page.setViewportSize({ width: 375, height: 812 });
        const mobile = await page.locator('.app-bar').evaluate(el => el.getBoundingClientRect().height);
        expect(mobile).toBeLessThanOrEqual(200);
    });

    test('no horizontal page scroll at 375px (home and t-test result)', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 812 });
        await boot(page);
        await uploadFile(page, 'datasets/demo_all_analysis.csv');
        await expect(page.locator('#main-file-info')).toBeVisible();
        const overflowHome = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflowHome).toBeLessThanOrEqual(1);

        await navigateToFeature(page, 'ttest');
        await selectStandardOption(page, '#group-var', '性別', 'label');
        await selectVariables(page, ['数学']);
        await page.click('#independent-btn-container button');
        await expect(page.locator('#results-section')).toBeVisible();
        const overflowResult = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflowResult).toBeLessThanOrEqual(1);
    });

    test('keyboard focus shows a visible outline', async ({ page }) => {
        await boot(page);
        await page.locator('[data-language-switcher] button[data-locale="ja"]').focus();
        await page.keyboard.press('Tab');
        const outline = await page.evaluate(() => {
            const style = getComputedStyle(document.activeElement as Element);
            return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
        });
        expect(outline.style).not.toBe('none');
        expect(outline.width).toBeGreaterThanOrEqual(2);
    });
});

test('method cards can be opened with the keyboard', async ({ page }) => {
    await page.goto('/');
    await page.click('#load-demo-btn');
    await page.click('.demo-option-btn[data-demo="demo_all_analysis.csv"]');
    await page.waitForSelector('#dataframe-container', { state: 'visible' });
    const card = page.locator('.feature-card[data-analysis="correlation"]');
    await expect(card).toHaveAttribute('role', 'button');
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#run-correlation-btn')).toBeVisible();
});

test('データを選ぶ前でも手法からデモを開き、閉じると選んだ手法に戻る', async ({ page }) => {
    await boot(page);
    const card = page.getByRole('button', { name: /単回帰分析/ }).first();
    await card.press('Enter');
    const dialog = page.locator('#demo-modal');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
    await card.press('Space');
    await dialog.locator('[data-demo="hs_regression_demo.csv"]').click();
    await expect(page.locator('#independent-var')).toBeVisible();
    await page.locator('.btn-back').first().click();
    await expect(card).toBeFocused();
});

test('説明図をキーボードで拡大でき、日英を切り替えても選択した列が残る', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 820 });
    await boot(page);
    await page.click('#load-demo-btn');
    await page.click('[data-demo="hs_regression_demo.csv"]');
    await expect(page.locator('#go-to-analysis')).toBeVisible();
    await page.click('[data-analysis="regression_simple"]');
    await page.selectOption('#independent-var', { label: '家庭学習時間' });
    const button = page.getByRole('button', { name: /説明図を拡大/ });
    await expect(button).toBeVisible();
    await button.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('予測');
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await page.locator('button[data-locale="en"]').first().click();
    await page.getByRole('button', { name: /Enlarge example/ }).click();
    await expect(dialog).toContainText(/predict/i);
    await page.keyboard.press('Escape');
    await expect(page.locator('#independent-var option:checked')).toHaveText('家庭学習時間');
});
