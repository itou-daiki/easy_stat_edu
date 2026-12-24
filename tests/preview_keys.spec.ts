import { expect, test } from '@playwright/test';

test('読込後にキーボードだけでデータプレビュー・要約統計量を開閉できる', async ({ page }) => {
    await page.goto('/');
    await page.locator('#main-data-file').setInputFiles({
        name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y\n1,2\n2,4\n3,5\n')
    });
    const headings = page.locator('#data-preview-section .collapsible-header');
    await expect(headings).toHaveCount(2);
    for (const heading of await headings.all()) {
        await expect(heading).toHaveAttribute('aria-expanded', 'false');
        await heading.focus();
        await page.keyboard.press('Enter');
        await expect(heading).toHaveAttribute('aria-expanded', 'true');
        const table = heading.locator('..').locator('table').first();
        await expect(table).toBeVisible();
        await page.keyboard.press('Space');
        await expect(heading).toHaveAttribute('aria-expanded', 'false');
        const body = heading.locator('..').locator('.collapsible-content');
        await expect(body).toHaveJSProperty('inert', true);
        await expect.poll(() => body.evaluate(el => el.getBoundingClientRect().height)).toBe(0);
    }
});
