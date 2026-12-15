import { expect, test } from '@playwright/test';
import { navigateToFeature, selectStandardOption, selectVariables } from './utils/test-helpers';

test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
    const rows = Array.from({ length: 60 }, (_, i) =>
        [i % 3 + 1, i % 2 ? 'A' : 'B', 40 + (i % 3) * 10 + i % 5, 40 + (i % 2) * 12 + i % 5].join(','));
    await page.locator('#main-data-file').setInputFiles({
        name: 'groups.csv', mimeType: 'text/csv',
        buffer: Buffer.from(['クラス,群,得点,満足度', ...rows].join('\n'))
    });
});

test('bulk and individual edits keep unrelated settings and show mixed states', async ({ page }) => {
    await navigateToFeature(page, 'ttest');
    await selectStandardOption(page, '#group-var', '群', 'label');
    await selectVariables(page, ['得点', '満足度']);
    await page.click('#run-independent-btn');
    const all = page.locator('[data-figure-scope="all"]');
    const plots = page.locator('#plots-container .js-plotly-plot');
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#interpretation-content mark').first()).toBeVisible();
    const view = page.locator('[data-visualization-input="bulk-chart-view"]');
    await view.selectOption('box');
    await expect.poll(() => plots.evaluateAll(nodes => nodes.map((n: any) => n.data[0].type)))
        .toEqual(['box', 'box']);
    await page.locator('[data-figure-scope="individual"]').click();
    const editors = page.locator('[data-editor-kind="plotly"]');
    await expect(editors).toHaveCount(2);
    const labels = editors.locator('[data-visualization-control="data-labels"]');
    await editors.first().locator('summary').click();
    await labels.first().uncheck();
    await all.click();
    await expect(page.locator('#show-data-labels')).toHaveJSProperty('indeterminate', true);
    await page.locator('#show-graph-title').uncheck();
    await expect.poll(() => plots.evaluateAll(nodes => nodes.map((n: any) => n.layout.title.text || '')))
        .toEqual(['', '']);
    await expect(labels.first()).not.toBeChecked();
    await expect(labels.last()).toBeChecked();
    await page.locator('#show-data-labels').click();
    await expect(labels.first()).toBeChecked();
    await expect(page.locator('#show-data-labels')).toHaveJSProperty('indeterminate', false);
    const bulk = page.locator('[data-editor-kind="bulk"]');
    await bulk.locator('summary').click();
    await bulk.locator('#show-y-label').uncheck();
    await expect(page.locator('#show-axis-labels')).toHaveJSProperty('indeterminate', true);
    await expect(editors.locator('[data-visualization-control="x-axis"]').first()).toBeChecked();
    await expect(editors.locator('[data-visualization-control="y-axis"]').last()).not.toBeChecked();
    await bulk.locator('[data-visualization-input="height"]').fill('410');
    await expect(bulk.locator('[data-visualization-control="bulk-size-enabled"]')).toBeChecked();
    await bulk.locator('.visualization-bulk-apply').click();
    await expect(editors.last().locator('[data-visualization-input="height"]')).toHaveValue('410');
    await bulk.locator('.visualization-item-editor-reset').click();
    await expect(view).toHaveValue('bar');
    await expect(page.locator('#show-axis-labels')).toBeChecked();
    await expect(page.locator('#show-graph-title')).toBeChecked();
    await expect(bulk.locator('[data-visualization-control="bulk-size-enabled"]')).not.toBeChecked();
    await page.click('#run-independent-btn');
    await expect(all).toHaveCount(1);
    await expect(page.locator('[data-editor-kind="bulk"]')).toHaveCount(1);
});

test('post hoc comparisons expand to fit all rows on desktop and phone', async ({ page }) => {
    await navigateToFeature(page, 'anova_one_way');
    await selectStandardOption(page, '#factor-var', 'クラス', 'label');
    await selectVariables(page, ['得点']);
    await page.click('#run-ind-btn-container button');
    const table = page.locator('.posthoc-results table').first();
    await expect(table).toContainText('対比');
    await expect(table.locator('tbody tr')).toHaveCount(3);
    for (const [width, locale] of [[1280, 'ja'], [375, 'ja'], [375, 'en']] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.locator(`[data-locale="${locale}"]`).click();
        await expect(table).toContainText(locale === 'ja' ? '対比' : 'Pair');
        await expect.poll(() => table.evaluate(el => {
            const wrapper = el.parentElement!;
            return Math.max(wrapper.scrollHeight - wrapper.clientHeight, wrapper.scrollWidth - wrapper.clientWidth);
        })).toBeLessThanOrEqual(1);
    }
});
