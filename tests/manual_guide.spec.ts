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
