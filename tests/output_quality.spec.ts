import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { navigateToFeature, selectVariables, uploadFile } from './utils/test-helpers';

test.beforeEach(async ({page}) => {
    await page.goto('/');
    await uploadFile(page, 'datasets/demo_all_analysis.csv');
});

test('copy includes the current title, formatted APA note and tabular values, not controls', async ({page, context}) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await navigateToFeature(page, 'ttest');
    await page.selectOption('#group-var', '性別');
    await selectVariables(page, ['数学']);
    await page.click('#independent-btn-container button');
    const panel = page.locator('.apa-table-wrapper').first();
    await panel.locator('summary').click();
    await panel.locator('[data-visualization-input=table-title]').fill('男女の平均');
    await panel.getByRole('button', {name:'表をコピー'}).click();
    const text = () => page.evaluate(() => navigator.clipboard.readText());
    await expect.poll(text).toContain('数学\t79.00 (13.81)\t71.60 (12.85)');
    expect(await text()).toContain('男女の平均');
    expect(await text()).toContain('Two-sided p values.');
    const html = await page.evaluate(async () => (await (await navigator.clipboard.read())[0].getType('text/html')).text());
    expect(html).toContain('<table');
    expect(html).not.toMatch(/<button|<script|<details|<input/);
    await panel.locator('[data-visualization-control=table-title]').uncheck();
    await panel.getByRole('button', {name:'表をコピー'}).click();
    await expect.poll(text).not.toContain('男女の平均');
    const regular = page.locator('#results-section [data-editor-kind=table]').first();
    await regular.locator('summary').click();
    await regular.getByRole('button', {name:'表をコピー'}).click();
    await expect.poll(text).toContain('数学\t30');
});

test('cross-tab cells, shading values and CSV follow the selected denominator', async ({page}) => {
    await navigateToFeature(page, 'cross_tabulation');
    await page.selectOption('#crosstab-row-var', '性別');
    await page.selectOption('#crosstab-col-var', 'クラス');
    await page.click('#run-crosstab-btn');
    for (const [mode, value] of [['row-pct','26.7%'], ['col-pct','36.4%'], ['total-pct','13.3%'], ['count','4']]) {
        await page.click('#crosstab-mode-' + mode);
        const rows = await page.locator('#crosstab-results table tr').evaluateAll(rows =>
            rows.map((row: HTMLTableRowElement) => Array.from(row.cells, cell => cell.innerText)));
        expect(rows[1][1]).toBe(value);
        const download = page.waitForEvent('download');
        await page.click('#crosstab-download-btn');
        const csv = await readFile(await (await download).path(), 'utf8');
        expect(csv.trim().split(/\r?\n/).slice(1)).toEqual(rows.slice(1).map(row => row.join(',')));
        const graph = page.locator('#crosstab-heatmap');
        expect(await graph.evaluate((el:any) => el.data[0].z[0][0])).toBeCloseTo(parseFloat(value), 1);
        await expect(graph.locator('.heatmap-label')).toContainText([value]);
        await expect(page.locator('#crosstab-results [data-editor-kind=table]')).toHaveCount(1);
    }
});

test('one-sample reference line spans the chart even beyond the observed data', async ({page}) => {
    await navigateToFeature(page, 'ttest');
    await page.click('input[name="test-type"][value="one-sample"]');
    await page.selectOption('#one-sample-var', '数学');
    await page.fill('#one-sample-mu', '110');
    await page.click('#run-one-sample-btn');
    const editor = page.locator('[data-editor-kind=plotly]').first();
    await editor.locator('summary').click();
    const plot = page.locator('#plot-0');
    await page.setViewportSize({width:390, height:844});
    await expect.poll(() => plot.evaluate((el:any) => el._fullLayout.width)).toBeLessThan(390);
    for (const type of ['bar','box','bar']) {
        await editor.locator('[data-visualization-input=chart-view]').selectOption(type);
        await expect.poll(() => plot.evaluate((el:any) => el.data[0].type)).toBe(type);
        await expect(plot.locator('.annotation-text')).toContainText(['110']);
        await expect.poll(() => plot.evaluate((el:any) => {
            const title = el.querySelector('.gtitle').getBoundingClientRect();
            const frame = el.getBoundingClientRect();
            return title.top > frame.top && title.bottom < frame.top + el._fullLayout._size.t;
        })).toBe(true);
        await expect.poll(() => plot.evaluate((el:any) => {
            const line = el.querySelector('.shapelayer path')?.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            return line && line.width > el._fullLayout._size.w - 1 && line.top > box.top && line.bottom < box.bottom;
        })).toBe(true);
    }
});

test('correlation values and matrix headers stay separate from editable axis titles', async ({page}) => {
    await navigateToFeature(page, 'correlation');
    await selectVariables(page, ['数学', '英語', '理科']);
    await page.click('#run-correlation-btn-container button');
    const editors = page.locator('[data-editor-kind=plotly]');
    await expect(editors).toHaveCount(2);
    await page.setViewportSize({width:390, height:844});
    const heatmap = page.locator('#correlation-heatmap');
    await expect.poll(() => heatmap.evaluate((el:any) => el._fullLayout.width)).toBeLessThan(390);
    expect(await editors.locator('[data-visualization-input=y-axis]').evaluateAll(
        fields => fields.map((field: HTMLInputElement) => field.value)
    )).toEqual(['', '']);
    await expect(heatmap.locator('.heatmap-label')).toHaveCount(9);
    const matrixLabels = page.locator('#scatter-matrix .annotation-text').getByText('数学', {exact:true});
    await expect(matrixLabels).toHaveCount(2);
    await editors.first().locator('summary').click();
    await editors.first().locator('[data-visualization-control=data-labels]').uncheck();
    await expect(heatmap.locator('.heatmap-label')).toHaveCount(0);
    await editors.last().locator('summary').click();
    await editors.last().locator('[data-visualization-control=y-axis]').uncheck();
    await expect(matrixLabels).toHaveCount(1);
    const points = page.locator('#scatter-matrix .scatterlayer .point');
    const coefficients = page.locator('#scatter-matrix .textpoint text');
    const originalPoints = await points.count();
    const matrixValues = editors.last().locator('[data-visualization-control=data-labels]');
    await expect(coefficients).toHaveCount(3);
    await matrixValues.uncheck();
    await expect(coefficients).toHaveCount(0);
    await expect(points).toHaveCount(originalPoints);
    await matrixValues.check();
    await expect(coefficients).toHaveCount(3);
    await expect(points).toHaveCount(originalPoints);
});

test('two-way means clear the error bars and the legend leaves room on a phone', async ({page}) => {
    await navigateToFeature(page, 'anova_two_way');
    await page.selectOption('#factor1-var', 'クラス');
    await page.selectOption('#factor2-var', '性別');
    await selectVariables(page, ['数学']);
    await page.click('#run-ind-btn-container button');
    await expect(page.locator('[data-editor-kind=plotly]').first()).toBeVisible();
    const plot = page.locator('.js-plotly-plot').first();
    await page.setViewportSize({width:390, height:844});
    await expect.poll(() => plot.evaluate((el:any) => el._fullLayout.width)).toBeLessThan(390);
    const labels = plot.locator('text.bartext');
    await expect(labels).toHaveCount(6);
    const collisions = await plot.evaluate(el => {
        const errorBars = Array.from(el.querySelectorAll('.errorbar path'), node => node.getBoundingClientRect());
        return Array.from(el.querySelectorAll('text.bartext')).filter(node => {
            const rect = node.getBoundingClientRect();
            return !rect.width || errorBars.some(bar => rect.left < bar.right && rect.right > bar.left &&
                rect.top < bar.bottom && rect.bottom > bar.top);
        }).map(node => node.textContent);
    });
    expect(collisions).toEqual([]);
    expect(await plot.evaluate((el:any) => el._fullLayout._size.w / el._fullLayout.width)).toBeGreaterThan(0.6);
    const editor = page.locator('[data-editor-kind=plotly]').first();
    await editor.locator('summary').click();
    await editor.locator('[data-visualization-input=chart-view]').selectOption('box');
    await expect(plot.locator('path.box')).toHaveCount(6);
    const centers = () => plot.evaluate((el:any) => {
        const center = (node: Element) => {
            const rect = node.getBoundingClientRect();
            return rect.x + rect.width / 2;
        };
        const boxes = Array.from<Element>(el.querySelectorAll('path.box')).map(center);
        const labels = Array.from<Element>(el.querySelectorAll('.annotation')).filter(node =>
            el.layout.annotations[Number(node.getAttribute('data-index'))]?.meta?.easyStatDataLabel).map(center);
        return labels.length === boxes.length && boxes.every((x, i) => Math.abs(x - labels[i]) < 2);
    });
    await expect.poll(centers).toBe(true);
    await editor.locator('[data-visualization-control=data-labels]').uncheck();
    await expect.poll(centers).toBe(false);
    await editor.locator('[data-visualization-control=data-labels]').check();
    await page.setViewportSize({width:1280, height:900});
    await expect.poll(() => plot.evaluate((el:any) => el._fullLayout.legend.orientation)).toBe('v');
    await expect.poll(centers).toBe(true);
    await plot.locator('.legendtoggle').first().click();
    await expect(plot.locator('path.box')).toHaveCount(4);
    await expect.poll(centers).toBe(true);
    await plot.locator('.legendtoggle').first().click();
    await expect(plot.locator('path.box')).toHaveCount(6);
    await expect.poll(centers).toBe(true);
});

test('PCA scree plot fits its grid after shrinking the window', async ({page}) => {
    await navigateToFeature(page, 'pca');
    await selectVariables(page, ['数学', '英語', '理科', '学習時間']);
    await page.click('#run-pca-btn-container button');
    await expect(page.locator('[data-editor-kind=plotly]')).toHaveCount(2);
    await page.setViewportSize({width:390, height:844});
    const scree = page.locator('#scree-plot');
    await expect.poll(() => scree.evaluate((el:any) => el._fullLayout.width)).toBeLessThan(390);
    await expect(scree.locator('text.bartext')).toHaveCount(4);
    expect(await scree.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
});

test('logistic confusion matrix draws one toggleable number per cell', async ({page}) => {
    await navigateToFeature(page, 'logistic_regression');
    await page.selectOption('#logistic-dep-var', '性別');
    await selectVariables(page, ['数学', '英語']);
    await page.click('#run-logistic-btn');
    const plot = page.locator('#logistic-confusion-plot');
    const editor = page.locator('[data-editor-kind=plotly]').last();
    await editor.locator('summary').click();
    const values = plot.locator('.annotation-text,.heatmap-label');
    await expect(values).toHaveCount(4);
    await editor.locator('[data-visualization-control=data-labels]').uncheck();
    await expect(values).toHaveCount(0);
});

test('time series title clears the legend and ACF labels remain readable on a phone', async ({page}) => {
    await navigateToFeature(page, 'time_series');
    await page.selectOption('#time-var', 'ID');
    await page.selectOption('#value-var', '数学');
    await page.click('#run-btn-container button');
    await expect(page.locator('[data-editor-kind=plotly]')).toHaveCount(2);
    await page.setViewportSize({width:390, height:844});
    const trend = page.locator('#ts-plot-section');
    await expect.poll(() => trend.evaluate((el:any) => el._fullLayout.width)).toBeLessThan(390);
    const gap = await trend.evaluate(el => el.querySelector('.legend')!.getBoundingClientRect().top -
        el.querySelector('.gtitle')!.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThan(0);
    const labels = page.locator('#ts-acf-section text.bartext');
    await expect(labels).toHaveCount(16);
    const minimum = await labels.evaluateAll(nodes => Math.min(...nodes.map(el => el.getBoundingClientRect().width)));
    expect(minimum).toBeGreaterThan(7);
});

test('regression diagnostic and path charts both fit and save on a phone', async ({page}) => {
    await navigateToFeature(page, 'regression_multiple');
    await page.selectOption('#dependent-vars', '理科', {force:true});
    await page.selectOption('#independent-vars', ['数学','英語'], {force:true});
    await page.click('#run-regression-btn-container button');
    await expect(page.locator('[data-editor-kind=plotly]')).toHaveCount(2);
    await page.setViewportSize({width:375, height:812});
    await expect.poll(() => page.locator('#plot-area').evaluate((el:any) => el._fullLayout.width)).toBeLessThan(375);
    for (const id of ['#plot-area', '#diagnostic-plot-0']) {
        const plot = page.locator(id);
        const camera = plot.locator('.modebar-btn[data-title*="png"]');
        await expect(camera).toBeVisible();
        const downloaded = page.waitForEvent('download');
        await camera.click();
        const png = await readFile(await (await downloaded).path());
        expect(png.readUInt32BE(16)).toBe(await plot.evaluate(el => el.clientWidth * 2));
        const cropped = await plot.evaluate(el => {
            const box = el.getBoundingClientRect();
            return Array.from(el.querySelectorAll('.annotation-text,.gtitle,.xtitle,.ytitle'))
                .filter(node => {
                    const r = node.getBoundingClientRect();
                    return r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1 || r.top < box.top - 1;
                }).map(node => node.textContent);
        });
        expect(cropped).toEqual([]);
    }
});
