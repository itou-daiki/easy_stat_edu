import { test, expect } from '@playwright/test';

test('図から分析を選び、日英切替後も元のガイドと図を利用できる', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto('/manual.html#choose-analysis');
    const map = page.locator('#choose-analysis .picture-map a');
    await expect(map).toHaveCount(9, { timeout: 3500 });
    for (const lang of ['ja', 'en', 'ja']) {
        await page.locator('[data-locale="' + lang + '"]').click();
        await expect(page.locator('.content-area section:not(.lab) > .lesson-picture')).toHaveCount(20);
        await expect(map).toHaveCount(9);
        await page.locator('#choose-analysis .picture-map a[href="#goal-relate"]').click();
        await expect(page.locator('#goal-relate h2')).toBeInViewport();
        const diagram = page.locator('#goal-relate .lesson-picture');
        await diagram.getByRole('button').last().click();
        await expect(diagram.getByRole('status')).toContainText('r = 0.00');
        await page.locator('#goal-relate a[href="#choose-analysis"]').click();
        await expect(page.locator('#choose-analysis h2')).toBeInViewport();
        await expect(page.locator('#faq details')).not.toHaveCount(0);
        await page.locator('#faq summary').first().click();
        await expect(page.locator('#faq details').first()).toHaveAttribute('open', '');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
    await page.locator('#goal-compare-2 .figure-link').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
        .poll(() => dialog.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(1000);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
});

test('図の数字はボタンで選んだ条件に対応し、行の対応と欠損を保つ', async ({ page }) => {
    await page.goto('/manual.html');
    const choose = async (id: string, i: number, expected: string) => {
        const figure = page.locator('#' + id + ' .lesson-picture');
        const choice = figure.getByRole('button').nth(i);
        await choice.click({ timeout: 3000 });
        await expect(choice).toHaveAttribute('aria-pressed', 'true');
        await expect(figure.getByRole('status')).toContainText(expected);
    };
    await choose('prep-pvalue', 1, '0.011');
    await choose('prep-pvalue', 0, '0.055');
    await choose('util-score', 4, '2.5');
    await choose('util-score', 0, '4.5');
    await choose('util-merge', 1, 'A02');
    await choose('goal-prop', 1, '25%');
    await choose('goal-compare-2', 1, '事前');
    await choose('goal-eda', 1, '中央値');
    await choose('goal-relate', 1, 'r = −1.00');
    await expect(page.locator('#prep-data .good-box td').last()).toHaveText('');
    await choose('goal-other', 1, '0.4');
    await expect(page.locator('#ai-assist .lesson-picture')).toContainText('個人情報');
});

test('予測の２つの入口、入力例の拡大、印刷後の開閉状態を確認する', async ({ page }) => {
    await page.goto('/manual.html');
    const map = page.locator('#choose-analysis .picture-map');
    const result = page.locator('#goal-predict .picture-output');
    for (const [key, method] of [
        ['yesno', 'ロジスティック回帰'],
        ['number', '単回帰'],
    ]) {
        await map.locator('[data-plot="' + key + '"]').click();
        await expect(result).toContainText(method);
        await expect(result).toBeInViewport();
    }
    await expect(page.locator('.figure-link')).toHaveCount(23);
    await expect(page.locator('#goal-compare-2 .lesson-picture tbody tr')).toHaveCount(6);
    await page.locator('#input-output .lab-shot').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName(/A1/);
    await dialog.locator('img').evaluate((img: HTMLImageElement) => img.decode());
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.locator('#prep-data .guide-notes > summary').click();
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(page.locator('.guide-notes:not([open])')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.guide-notes[open]')).toHaveCount(1);
    await expect(page.locator('#prep-data .guide-notes')).toHaveAttribute('open', '');
});
