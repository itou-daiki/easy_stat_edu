import { expect, test } from '@playwright/test';
import path from 'path';

test('描画中は画像保存を無効にし、保存処理の準備ができた図だけ有効にする', async ({ page }) => {
    await page.goto('/');
    await page.locator('#main-data-file').setInputFiles(path.join(__dirname, '../datasets/demo_all_analysis.csv'));
    await page.locator('.feature-card[data-analysis="text_mining"]').click();
    await page.locator('#text-var').selectOption({ label: '感想' });
    const selector = '#overall-results .download-btn[data-target^="overall-"]';
    await page.evaluate(selector => {
        // 初回描画時の状態を保持し、マシンの速度に左右されず検査する。
        const observer = new MutationObserver(() => {
            const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(selector));
            if (!buttons.length) return;
            observer.disconnect();
            buttons.forEach(button => button.dataset.initialState = button.disabled ? 'disabled' : 'active');
        });
        observer.observe(document.querySelector('#analysis-results')!, { childList: true, subtree: true });
    }, selector);
    await page.locator('#run-text-btn-container button').click();
    await expect(page.locator(selector)).toHaveCount(3, { timeout: 45_000 });
    const initial = await page.locator(selector).evaluateAll(items => items.map(b => b.getAttribute('data-initial-state')));
    expect(initial).toEqual(['disabled', 'disabled', 'disabled']);
    for (const target of ['overall-wordcloud', 'overall-wordcloud-tfidf', 'overall-network']) {
        await expect(page.locator('.download-btn[data-target="' + target + '"]')).toBeEnabled({ timeout: 15_000 });
    }
});
