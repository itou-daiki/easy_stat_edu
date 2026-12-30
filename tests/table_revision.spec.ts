import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ storageState: { cookies: [], origins: [] } });

const cell = (p: Page, row: number, column = 0) =>
    p.locator(`[data-grid-cell][data-grid-row="${row}"][data-grid-column="${column}"]`);
const load = (p: Page) => p.locator('#load-pasted-data-btn').press('Enter');
const summary = '#summary-stats-container';

test.beforeEach(async ({ page: p }) => {
    await p.goto('/');
    await p.locator('#data-source-paste-tab').press('Enter');
    await cell(p, 0).fill('待ち時間（分）');
    await cell(p, 0).press('Enter');
    for (const value of ['2', '3', '3', '4', '8']) {
        await p.keyboard.type(value);
        await p.keyboard.press('Enter');
    }
    await load(p);
    await p.locator('#data-preview-section .collapsible-header').last().click();
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('4.000');
    await expect(p.locator(summary + ' td').nth(6)).toHaveText('3.000');
});

test('edited rows cannot lead to the previous analysis or its CSV', async ({ page: p }) => {
    await cell(p, 6).fill('222');
    await expect(p.locator('#grid-pending')).toBeVisible();
    await expect(p.locator('#go-to-analysis')).toBeHidden();
    await expect(p.locator('#navigation-section')).toBeHidden();
    await expect(p.locator(summary)).toBeHidden();
    await cell(p, 6).fill('22');
    await load(p);
    await expect(p.locator('#grid-pending')).toBeHidden();
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('7.000');
    await expect(p.locator(summary + ' td').nth(6)).toHaveText('3.500');
    await p.click('#go-to-analysis');
    await p.check('[name=guided-purpose][value=overview]');
    await p.click('#guided-run-btn');
    await expect(p.locator('#eda-summary-content tbody tr').first().locator('td').nth(1)).toHaveText('6');
    await p.click('#ai-assist-toggle');
    const [download] = await Promise.all([
        p.waitForEvent('download'), p.click('#ai-download-masked-csv-btn')
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv.trim().split(/\r?\n/)).toEqual(['待ち時間（分）', '2', '3', '3', '4', '8', '22']);
});

test('Escape cancels a replacement, restore recovers the raw grid even after clearing', async ({ page: p }) => {
    await cell(p, 5).click();
    await p.keyboard.type('999');
    await p.keyboard.press('Escape');
    await expect(cell(p, 5)).toHaveText('8');
    await expect(p.locator('#grid-pending')).toBeHidden();
    await cell(p, 5).fill('0');
    await expect(p.locator('#grid-pending')).toBeVisible();
    await expect(p.locator(summary)).toBeHidden();
    await cell(p, 5).fill('8');
    await expect(p.locator('#grid-pending')).toBeHidden();
    await cell(p, 5).fill('8.00');
    await load(p);
    await p.click('#clear-table-input-btn');
    await p.click('#data-source-file-tab');
    await expect(p.locator('#navigation-section')).toBeHidden();
    await p.locator('#restore-loaded-grid').press('Enter');
    await expect(cell(p, 5)).toHaveText('8.00');
    await expect(p.locator('#navigation-section')).toBeVisible();
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('4.000');
});

test('a new CSV has its own results and keeps the manual draft separate', async ({ page: p }) => {
    await cell(p, 6).fill('22');
    await p.click('#data-source-file-tab');
    await p.setInputFiles('#main-data-file', {
        name: 'distance.csv', mimeType: 'text/csv', buffer: Buffer.from('距離\n5\n10\n12')
    });
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('9.000');
    await expect(p.locator('#grid-pending')).toBeHidden();
    await p.click('#data-source-paste-tab');
    await expect(cell(p, 6)).toHaveText('22');
    await expect(p.locator('#main-file-info')).toContainText('distance.csv');
    await load(p);
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('7.000');
});

test('direct text insertion without a keydown replaces only the active cell', async ({ page: p }) => {
    await cell(p, 2).click();
    await p.keyboard.press('Delete');
    await cell(p, 4).click();
    await p.keyboard.insertText('0');
    await expect(cell(p, 4)).toHaveText('0');
    await p.keyboard.press('Escape');
    await expect(cell(p, 4)).toHaveText('4');
    await p.keyboard.type('0');
    await p.keyboard.press('Enter');
    await expect(cell(p, 4)).toHaveText('0');
    await expect(cell(p, 2)).toHaveText('');
});

test('blank lines, missing values and zero have distinct counts and preserve positions', async ({ page: p }) => {
    await cell(p, 2).fill('');
    await cell(p, 4).fill('0');
    await expect(cell(p, 4)).toHaveText('0');
    await cell(p, 6).fill('22');
    await load(p);
    await expect(p.locator(summary)).toContainText('空行を1行除外（3行目）');
    await expect(p.locator(summary + ' .summary-valid')).toHaveText('5');
    await expect(p.locator(summary + ' td').nth(3)).toHaveText('7.000');
    await cell(p, 0, 1).fill('条件');
    await cell(p, 2, 1).fill('雨');
    await load(p);
    await expect(p.locator(summary)).not.toContainText('空行');
    const row = p.locator(summary + ' tbody tr').first();
    await expect(row.locator('.summary-valid')).toHaveText('5');
    await expect(row.locator('td').nth(2)).toHaveText('16.7%');
    await expect(row.locator('td').nth(5)).toHaveText('0.000');
    await expect(row.locator('td').nth(7)).toHaveText('22.000');
    await expect(cell(p, 2)).toHaveText('');
    await expect(cell(p, 4)).toHaveText('0');
    await expect(cell(p, 6)).toHaveText('22');
});

test('on phones the named mean and median fit together without horizontal scrolling', async ({ page: p }) => {
    for (const width of [390, 320]) {
        await p.setViewportSize({ width, height: 844 });
        const table = p.locator(summary + ' .summary-table');
        await table.scrollIntoViewIfNeeded();
        for (const i of [3, 6]) await expect(table.locator('td').nth(i)).toBeInViewport({ ratio: 0.95 });
        expect(await table.evaluate(t => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(1);
    }
    await p.click('[data-locale=en]');
    await expect(p.locator(summary)).toContainText('Median');
    await cell(p, 5).fill('0');
    await expect(p.locator('#grid-pending')).toContainText('not applied');
});
