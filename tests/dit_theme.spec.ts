import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, colorScheme: 'light' });

const toggle = '[data-dit-theme-toggle]';
const key = 'dit-lab-theme';
async function checkTheme(p: Page, dark: boolean) {
    await expect(p.locator('html')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
    await expect(p.locator(toggle)).toHaveAttribute('aria-pressed', String(dark));
    expect(await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
        .toBe(dark ? 'dark' : 'light');
}

// Include the surface behind transparent controls. A missing stylesheet once
// left the selected language and the guide's CSV link white on white.
async function contrast(p: Page, selector: string) {
    const ratio = await p.locator(selector).first().evaluate(el => {
        function luminance(color: string) {
            const [r, g, b] = color.match(/[\d.]+/g)!.map(Number).map(n => {
                const v = n / 255;
                return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
            });
            return .2126 * r + .7152 * g + .0722 * b;
        }
        const ink = luminance(getComputedStyle(el).color);
        let surface = el;
        while (surface.parentElement && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)')
            surface = surface.parentElement;
        const paper = luminance(getComputedStyle(surface).backgroundColor);
        return (Math.max(ink, paper) + .05) / (Math.min(ink, paper) + .05);
    });
    expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
}

for (const url of ['/', '/manual.html']) {
    test(`shared navigation, readable actions and print layout on ${url}`, async ({ page: p }) => {
        await p.goto(url);
        await expect(p.locator('header [data-dit-logo] img[alt="Dit-Lab."]')).toBeVisible();
        await expect(p.locator('[data-dit-logo]')).toHaveCount(1);
        await expect(p.locator('[data-dit-logo]')).toHaveAttribute('href', 'https://dit-lab.jp/');
        await expect(p.locator(toggle)).toHaveCount(1);
        await expect(p.locator('[data-dit-credit]')).toHaveCount(2);
        for (const position of ['header', 'footer']) {
            const credit = p.locator(`${position} [data-dit-credit="${position}"]`);
            await expect(credit).toHaveText('Created by Dit-Lab,(Daiki ITO)');
            await expect(credit).toHaveAttribute('href', 'https://dit-lab.jp/profile/');
        }
        for (const width of [1280, 390, 320]) {
            await p.setViewportSize({ width, height: 844 });
            for (const lang of ['ja', 'en']) {
                await p.locator(`[data-locale=${lang}]`).click();
                await expect(p.locator(toggle)).toHaveAccessibleName(lang === 'en' ? 'Dark mode' : 'ダークモード');
                await expect(p.locator('header [data-dit-credit]')).toBeVisible();
                expect(await p.evaluate(() => {
                    const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
                    const logo = rect('[data-dit-logo]'), name = rect('.hero-title');
                    const credit = rect('[data-dit-credit=header]'), mode = rect('[data-dit-theme-toggle]');
                    return document.documentElement.scrollWidth <= innerWidth &&
                        logo.width === 44 && logo.right <= name.left && credit.top >= name.bottom - 1 &&
                        mode.width === 44 && mode.height === 44 && mode.left >= credit.right &&
                        mode.right <= innerWidth && Math.abs(mode.top - logo.top) < 2 &&
                        Array.from(document.querySelectorAll('header a,header button')).every(el =>
                            el.getBoundingClientRect().right <= mode.right + 1);
                })).toBe(true);
                await checkTheme(p, false);
                for (const dark of [true, false]) {
                    await p.locator(toggle).press(dark ? 'Space' : 'Enter');
                    await checkTheme(p, dark);
                    await contrast(p, '[data-locale][aria-checked=true]');
                    await contrast(p, url === '/' ? '#main-upload-btn' : '#quick-start a[download]');
                }
            }
            for (const dark of [true, false]) {
                await p.locator(toggle).click();
                await p.reload();
                await checkTheme(p, dark);
            }
        }
        await p.locator(toggle).click();
        await p.emulateMedia({ media: 'print' });
        for (const el of await p.locator('[data-dit-logo],[data-dit-credit],[data-dit-theme-toggle]').all())
            await expect(el).toBeHidden();
    });
}

test('OS default follows changes, explicit choices propagate across guide and app', async ({ page: p }) => {
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.goto('/');
    await checkTheme(p, true);
    await p.emulateMedia({ colorScheme: 'light' });
    await checkTheme(p, false);
    const guide = await p.context().newPage();
    await guide.goto('/manual.html');
    await p.locator(toggle).click();
    await checkTheme(guide, true);
    expect(await p.evaluate(k => localStorage.getItem(k), key)).toBe('dark');
    await guide.locator(toggle).click();
    await p.emulateMedia({ colorScheme: 'dark' });
    await checkTheme(p, false);
    await guide.close();
});

test('storage denied still allows theme changes and preserves the manual entry', async ({ page: p }) => {
    await p.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });
    });
    await p.goto('/');
    await p.locator('#data-source-paste-tab').press('Enter');
    const cell = p.locator('[data-grid-cell]').first();
    await cell.fill('時間');
    await p.locator(toggle).press('Space');
    await checkTheme(p, true);
    await expect(cell).toHaveText('時間');
    await contrast(p, '[data-grid-cell]');
    await p.locator(toggle).press('Space');
    await checkTheme(p, false);
});

test('a theme change keeps the plotted pairs, results and original rows', async ({ page: p }) => {
    await p.goto('/');
    await p.click('#load-demo-btn');
    await p.click('#shot-example');
    await expect(p.locator('.reading [data-point]')).toHaveCount(16);
    await p.locator(toggle).click();
    await checkTheme(p, true);
    await expect(p.locator('.reading [data-point]')).toHaveCount(16);
    await expect(p.locator('.reading-means dd')).toHaveText(['9.44','12.13']);
    await contrast(p, '.reading-stat dd');
    // Plotly renders its own dark ticks and labels on light graph paper.
    await expect(p.locator('#plot-0 .main-svg').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    for (const selector of ['.ttest-radio-label.selected p', '#paired-var-pre-container label', '#add-pair-btn',
        '.selected-pair-item span', 'mark.finding', '.finding-stats', '.apa-table-note']) {
        await expect(p.locator(selector).first()).toBeAttached();
        await contrast(p, selector);
    }
    await p.locator('.reading [data-source]').press('Enter');
    await expect(p.locator('.pair-trace li')).toHaveCount(18);
    const goal = p.locator('.guided-path li').first();
    await p.click('[data-locale=en]');
    await expect(goal).toContainText('Compare averages / Same people');
    await expect(p.locator('.reading [data-point]')).toHaveCount(16);
    await p.click('[data-locale=ja]');
    await expect(goal).toContainText('平均値を比較する / 同じ人');
});

test('method suggestions stay readable while selecting columns in dark mode', async ({ page: p }) => {
    await p.goto('/');
    await p.click(toggle);
    await p.click('#load-demo-btn');
    await p.click('[data-demo="demo_all_analysis.csv"]');
    await p.click('[data-ui-mode="all"]');
    await p.click('.feature-card[data-analysis="analysis_support"]');
    await contrast(p, '#analysis-content .beginner-explanation li');
    await expect(p.locator('.example-zoom svg')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await p.locator('.example-zoom').press('Enter');
    await expect(p.locator('.analysis-example svg')).toBeVisible();
    await expect(p.locator('.analysis-example svg')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await p.keyboard.press('Escape');
    await p.click('#support-multiselect .multiselect-input');
    for (const variable of ['数学', '理科']) {
        await p.locator('.multiselect-option').filter({ hasText: variable }).click();
    }
    await expect(p.locator('#recommendation-list')).toContainText('相関分析');
    await contrast(p, '.as-rec-head h5');
    await contrast(p, '.as-tag');
    await p.click(toggle);
    await expect(p.locator('#recommendation-list')).toContainText('相関分析');
    await contrast(p, '.as-rec-head h5');
});
