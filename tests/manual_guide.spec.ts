import { test, expect } from '@playwright/test';

test('初回実習のCSVと答え合わせが日英でそろい、モバイルの目次から移動できる', async ({ page, request }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/manual.html');
    const csvPath = await page.locator('#quick-start a[download]').getAttribute('href');
    expect(csvPath).toBe('datasets/regression_train.csv');
    const data = await request.get('/' + csvPath);
    expect(data.ok()).toBeTruthy();
    const rows = (await data.text()).trim().split(/\r?\n/);
    expect(rows.length).toBe(106);
    expect(rows[0].split(',')).toHaveLength(7);
    expect(rows.filter(row => row.startsWith('82,')).map(row => row.split(',').pop()).sort())
        .toEqual(['2452', '2896', '2910', '3180']);
    for (const language of ['ja', 'en', 'ja']) {
        await page.click('[data-locale="' + language + '"]');
        const guide = page.locator('#quick-start');
        await expect(guide).toContainText(language === 'ja' ? '順位を使った単調な関係' : 'Monotone relationship using ranks');
        await expect(guide).toContainText(language === 'ja' ? '散布図行列' : 'Scatterplot matrix');
        await expect(guide).toContainText(language === 'ja' ? '左下' : 'lower left');
        await expect(guide.locator('.lab-hero figure')).toBeVisible();
        await expect(guide.locator('.lab-shot:visible')).toHaveCount(3);
        await guide.locator('.lab-shot:visible').nth(1).click();
        await expect(page.getByRole('dialog')).toHaveAccessibleName(language === 'ja' ? /順位を使った単調な関係/ : /Monotone relationship using ranks/);
        await expect.poll(() => page.getByRole('dialog').locator('img').evaluate(
            (img: HTMLImageElement) => img.naturalWidth
        )).toBeGreaterThan(450);
        const radioLeft = await page.locator('.shot-view').evaluate(view => {
            const image = view.querySelector('img')!.getBoundingClientRect();
            // The selected radio button is 24px from the left in the 486px-wide Q2 capture.
            return image.left + image.width * 24 / 486 - view.getBoundingClientRect().left;
        });
        expect(radioLeft).toBeGreaterThan(12);
        expect(radioLeft).toBeLessThan(80);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
        await expect(guide.locator('table')).toContainText('0.918');
        await expect(guide.locator('.fix').last()).toContainText('0.925');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        expect(await page.evaluate(() =>
            Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')).filter(a => !document.querySelector(a.hash)).map(a => a.hash)
        )).toEqual([]);
        await page.click('.contents > summary');
        await page.click('.contents a[href="#goal-relate"]');
        await expect(page.locator('.contents')).not.toHaveAttribute('open');
        await expect(page.locator('#goal-relate h2')).toBeInViewport();
    }
});
