import { expect, test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { navigateToFeature, selectVariables } from './utils/test-helpers';

// Read the rendered SVG, including the actual font metrics and Plotly's final margins.
async function checkBrackets(plot: Locator, count: number) {
    await expect.poll(() => plot.evaluate(el => {
        const bounds = (node: Element) => node.getBoundingClientRect();
        const frame = bounds(el.querySelector('.nsewdrag')!);
        const center = (r: DOMRect) => (r.left + r.right) / 2;
        const bars = Array.from(el.querySelectorAll('.barlayer .point path, path.box'), bounds);
        const labels = Array.from(el.querySelectorAll('.annotation-text'))
            .filter(node => /^(?:\*{1,3}|†)$/.test(node.textContent!.trim())).map(bounds);
        const lines = Array.from(el.querySelectorAll('.shapelayer path'), bounds);
        const bridges = lines.filter(r => r.width > 2);
        const data = [...bars, ...Array.from(el.querySelectorAll('.errorbar path, .boxlayer .point'), bounds)];
        const intersects = (l: DOMRect, r: DOMRect) =>
            l.left < r.right + 1 && l.right > r.left - 1 && l.top < r.bottom + 1 && l.bottom > r.top - 1;
        return {
            count: labels.length, bridges: bridges.length,
            inside: labels.every(l => l.top >= frame.top + 8 && l.bottom < frame.bottom &&
                l.left >= frame.left && l.right <= frame.right),
            centered: labels.every((l, i) => bridges[i] && Math.abs(center(l) - center(bridges[i])) < 1 &&
                bridges[i].top - l.bottom >= 0 && bridges[i].top - l.bottom < 8),
            aligned: bridges.every(line => [line.left, line.right].every(x =>
                bars.some(bar => Math.abs(center(bar) - x) < 1))),
            clear: labels.every(l => !lines.some(line => intersects(l, line)) &&
                !labels.some(other => other !== l && intersects(l, other))),
            aboveData: lines.every(line => !data.some(d => intersects(line, d)))
        };
    })).toEqual({ count, bridges: count, inside: true, centered: true, aligned: true, clear: true, aboveData: true });
}

for (const grouped of [false, true]) {
    test(`six comparisons remain readable after resizing, changing scales and switching views (${grouped ? 'two' : 'one'}-way)`, async ({ page }) => {
        const k = grouped ? 3 : 4;
        const rows = Array.from({length: 20 * k}, (_, i) => {
            const group = i % k;
            const second = i % (2 * k) >= k;
            const value = 40 + (grouped && second ? k - 1 - group : group) * 20 + Math.floor(i / (2 * k)) % 5;
            return ['ABCD'[group], second ? '男' : '女', value].join(',');
        });
        await page.goto('/');
        await page.setInputFiles('#main-data-file', {
            name: 'groups.csv', mimeType: 'text/csv',
            buffer: Buffer.from(['クラス,性別,数学', ...rows].join('\n'))
        });
        await navigateToFeature(page, grouped ? 'anova_two_way' : 'anova_one_way');
        await page.selectOption(grouped ? '#factor1-var' : '#factor-var', 'クラス');
        if (grouped) await page.selectOption('#factor2-var', '性別');
        await selectVariables(page, ['数学']);
        await page.click('#run-ind-btn-container button');
        const plot = page.locator('.js-plotly-plot').first();
        const editor = page.locator('[data-editor-kind=plotly]').first();
        const input = (key: string) => editor.locator(`[data-visualization-input="${key}"]`);
        await editor.locator('summary').click();
        await checkBrackets(plot, 6);
        await input('yaxis-range-auto').uncheck();
        await input('yaxis-range-min').fill('-500');
        await input('yaxis-range-max').fill('1500');
        await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.yaxis.range)).toEqual([-500, 1500]);
        await input('chart-view').selectOption('box');
        await expect(plot.locator('path.box')).toHaveCount(grouped ? 6 : 4);
        await input('chart-view').selectOption('bar');
        await expect(plot.locator('.barlayer .point path')).toHaveCount(grouped ? 6 : 4);
        await input('yaxis-range-auto').check();
        await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.yaxis.range[0])).toBe(0);
        await plot.locator('.modebar-btn[data-title="Zoom in"]').click();
        await checkBrackets(plot, 0);
        await plot.locator('.modebar-btn[data-title="Reset axes"]').click();
        await checkBrackets(plot, 6);
        await page.setViewportSize({width: 390, height: 844});
        await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.width)).toBeLessThan(390);
        await checkBrackets(plot, 6);
        await input('chart-view').selectOption('box');
        await expect(plot.locator('path.box')).toHaveCount(grouped ? 6 : 4);
        await input('height').fill('240');
        await expect(input('aspect-ratio')).toHaveValue('custom');
        await expect(editor.getByRole('status').filter({hasText:'比較線'})).toBeVisible();
        await checkBrackets(plot, 6);
        const downloaded = page.waitForEvent('download');
        await plot.locator('.modebar-btn[data-title="Download plot as a png"]').click();
        const png = await readFile(await (await downloaded).path());
        const figure = await plot.boundingBox();
        expect(png.readUInt32BE(16)).toBe(figure!.width * 2);
        expect(png.readUInt32BE(20)).toBe(figure!.height * 2);
        await input('yaxis-range-auto').uncheck();
        await input('yaxis-range-max').fill('500');
        await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.yaxis.range[1])).toBe(500);
        await checkBrackets(plot, 6);
        await input('yaxis-range-auto').check();
        await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.yaxis.range[1])).toBeLessThan(500);
        await checkBrackets(plot, 6);
        if (grouped) {
            await plot.locator('.legendtoggle').first().click();
            await expect(plot.locator('path.box')).toHaveCount(4);
            await checkBrackets(plot, 0);
            await plot.locator('.legendtoggle').first().click();
            await expect(plot.locator('path.box')).toHaveCount(6);
            await checkBrackets(plot, 6);
        }
    });
}

test('numeric group codes are categories, including on zoom reset and box plots', async ({page}) => {
    const rows = Array.from({length: 30}, (_, i) => [i % 2 ? 10 : 20, (i % 2) * 30 + i % 5].join(','));
    await page.goto('/');
    await page.setInputFiles('#main-data-file', {
        name: 'codes.csv', mimeType: 'text/csv', buffer: Buffer.from(['群,数学', ...rows].join('\n'))
    });
    await navigateToFeature(page, 'ttest');
    await page.selectOption('#group-var', '群');
    await selectVariables(page, ['数学']);
    await page.click('#run-independent-btn');
    const plot = page.locator('#plot-0');
    const editor = page.locator('[data-editor-kind=plotly]').first();
    await editor.locator('summary').click();
    await checkBrackets(plot, 1);
    await editor.locator('[data-visualization-input=chart-view]').selectOption('box');
    await expect(plot.locator('path.box')).toHaveCount(2);
    await checkBrackets(plot, 1);
    await plot.locator('.modebar-btn[data-title="Autoscale"]').click();
    await checkBrackets(plot, 1);
});

test('a tall stack of 15 comparisons leaves the whole title visible on a phone', async ({page}) => {
    const rows = Array.from({length: 120}, (_, i) => ['ABCDEF'[i % 6], 40 + (i % 6) * 20 + (i % 5)].join(','));
    await page.goto('/');
    await page.setInputFiles('#main-data-file', {
        name: 'many-groups.csv', mimeType: 'text/csv', buffer: Buffer.from(['群,得点', ...rows].join('\n'))
    });
    await navigateToFeature(page, 'anova_one_way');
    await page.selectOption('#factor-var', '群');
    await selectVariables(page, ['得点']);
    await page.click('#run-ind-btn-container button');
    const plot = page.locator('#anova-plot-0');
    const editor = page.locator('[data-editor-kind=plotly]').first();
    await editor.locator('summary').click();
    await page.setViewportSize({width: 390, height: 844});
    await editor.locator('[data-visualization-input=aspect-ratio]').selectOption('16:9');
    await expect.poll(() => plot.evaluate((el: any) => el._fullLayout.width)).toBeLessThan(390);
    await checkBrackets(plot, 15);
    await expect.poll(() => plot.evaluate(el => {
        const title = Array.from(el.querySelectorAll('.annotation-text'))
            .find(node => node.textContent?.includes('平均値の比較'));
        return title ? el.getBoundingClientRect().bottom - title.getBoundingClientRect().bottom : -1;
    })).toBeGreaterThan(5);
});
