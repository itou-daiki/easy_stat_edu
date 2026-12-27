import { expect, test, type Page } from '@playwright/test';
import path from 'path';

async function start(page: Page, hash = '') {
    await page.goto('/' + hash);
    await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
}

async function correlation(page: Page) {
    await page.locator('#main-data-file').setInputFiles(path.join(__dirname, '../datasets/highschool_life_demo.csv'));
    await page.locator('.feature-card[data-analysis="correlation"]').click();
    for (const label of ['スマホ時間', '睡眠時間']) {
        if (!(await page.locator('#correlation-vars-container .multiselect-dropdown').isVisible())) {
            await page.locator('#correlation-vars-container .multiselect-input').click();
        }
        await page.locator('#correlation-vars-container .multiselect-option').filter({ hasText: label }).first().click();
    }
    await page.locator('body').click({ position: { x: 0, y: 0 } });
    await page.locator('#run-correlation-btn').click();
    await expect(page.locator('#correlation-table table')).toBeVisible();
}

test('授業設定で表示を切り替え、配付リンクでは群を固定する', async ({ page }) => {
    await start(page);
    const settings = page.getByRole('button', { name: '授業設定' });
    const book = page.getByRole('button', { name: '探究ノート', exact: true });
    await expect(settings).toContainText('教員用');
    await settings.click({ timeout: 3000 });
    await expect(page.getByRole('dialog', { name: '授業設定' })).toContainText('この端末での確認用');
    await expect(page.getByLabel('通常提示群', { exact: true })).toBeChecked();
    await page.getByLabel('判断支援群', { exact: true }).check();
    const links = await page.locator('dialog[open] input[readonly]').evaluateAll(
        nodes => nodes.map(n => (n as HTMLInputElement).value)
    );
    expect(links.map(link => new URL(link).hash)).toEqual(['#lesson=standard', '#lesson=decision']);
    await page.getByRole('button', { name: '表示を切り替える' }).click();
    await correlation(page);
    await expect(book).toBeVisible();
    await settings.click();
    await page.getByLabel('通常提示群', { exact: true }).check();
    await page.getByRole('button', { name: '表示を切り替える' }).click();
    await expect(book).toHaveCount(0);
    for (const link of links) {
        await page.goto(link);
        await expect(settings).toHaveCount(0);
        await expect(book).toHaveCount(link.endsWith('decision') ? 1 : 0);
        await page.locator('#ai-assist-toggle').click();
        await expect(page.locator('#ai-correlation-check')).toBeVisible();
        await page.locator('#ai-assist-close').click();
    }
});

async function firstView(page: Page) {
    await start(page, '#lesson=decision');
    await correlation(page);
    await page.getByRole('button', { name: '探究ノート', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '探究ノート' });
    await expect(dialog).toBeVisible({ timeout: 2500 });
    await dialog.getByLabel('探究の問い').fill('スマホ時間と睡眠時間の関係は？');
    await dialog.getByLabel('助言を読む前の見通し').fill('短くなる傾向。個人別でも同じ？');
    await dialog.getByRole('button', { name: '見通しを残す' }).click();
    return dialog;
}

test('⑥ 初案と根拠セルと助言の扱いを関連付け、理由なしでは次に進めない', async ({ page }) => {
    const dialog = await firstView(page);
    await expect(dialog).toContainText('個人別でも同じ？');
    await dialog.getByLabel('AIの助言の要点').fill('スマホ時間を減らすと睡眠時間が増える');
    await dialog.getByRole('radio', { name: '修正' }).check();
    await dialog.getByRole('button', { name: '結果表から選ぶ' }).click();
    await dialog.getByRole('button', { name: /-0\.535/ }).first().click();
    await expect(dialog.getByLabel('根拠にした箇所')).toHaveValue(/スマホ時間.*睡眠時間|睡眠時間.*スマホ時間/);
    await dialog.getByRole('button', { name: '次の方針へ' }).click();
    await expect(dialog.getByLabel('判断の理由')).toBeFocused();
    await dialog.getByLabel('判断の理由').fill('関連はあるが、因果は分からない');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '探究ノート', exact: true }).click();
    await expect(dialog.getByLabel('判断の理由')).toHaveValue('関連はあるが、因果は分からない');
    await dialog.getByRole('button', { name: '次の方針へ' }).click();
    await expect(dialog).toContainText('次の方針');
    await expect(dialog).toContainText('関連はあるが、因果は分からない');
});

async function judge(page: Page) {
    const dialog = await firstView(page);
    await dialog.getByLabel('AIの助言の要点').fill('通学時間にも注目');
    await dialog.getByRole('radio', { name: '保留' }).check();
    await dialog.getByLabel('根拠にした箇所').fill('散布図の右端');
    await dialog.getByLabel('判断の理由').fill('外れた点を先に確かめたい');
    await dialog.getByRole('button', { name: '次の方針へ' }).click();
    return dialog;
}

test('⑦ 再分析を記録し、同じデータで指定した分析画面に進む', async ({ page }) => {
    const dialog = await judge(page);
    await dialog.getByRole('radio', { name: '再分析' }).check({ timeout: 2500 });
    await dialog.getByLabel('次に使う機能').selectOption({ label: '探索的データ分析（EDA）' });
    await dialog.getByLabel('次に確かめること').fill('睡眠時間の分布を調べる');
    await dialog.getByRole('button', { name: '記録して分析へ' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.locator('#eda-summary-stats')).toContainText('睡眠時間');
    const plan = page.getByRole('region', { name: '今回確かめること' });
    await expect(plan).toContainText('睡眠時間の分布を調べる');
    await expect(plan).toContainText('スマホ時間と睡眠時間の関係は？');
    await page.getByRole('button', { name: '探究ノート', exact: true }).click();
    await expect(dialog.getByLabel('探究の問い')).toHaveValue('スマホ時間と睡眠時間の関係は？');
    await dialog.getByRole('button', { name: /記録を見る/ }).click();
    await expect(dialog).toContainText('睡眠時間の分布を調べる');
    await expect(dialog).toContainText('通学時間にも注目');
    await expect(dialog).toContainText('保留');
    await expect(dialog).toContainText('散布図の右端');
    await expect(dialog).toContainText('探索的データ分析（EDA）');
    await page.keyboard.press('Escape');
    await page.goto('/#lesson=standard');
    await expect(plan).toHaveCount(0);
    await expect(page.locator('#eda-summary-stats')).toContainText('睡眠時間');
});

for (const [route, label, note] of [
    ['追加調査', '追加調査の計画', '同じ人に7日間の記録を依頼する'],
    ['終了', '問いへの答えと終了する理由', '対象の60人の傾向までを結論とする']
]) {
    test('⑦ ' + route + 'の記録を手元に保存できる。群を変更すると残らない', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 740 });
        const dialog = await judge(page);
        await dialog.getByRole('radio', { name: route }).check();
        await expect(dialog.getByLabel('次に使う機能')).toBeHidden();
        await dialog.getByLabel(label).fill(note);
        await dialog.getByRole('button', { name: '判断に戻る' }).click();
        await dialog.getByRole('button', { name: '次の方針へ' }).click();
        await expect(dialog.getByLabel(label)).toHaveValue(note);
        await dialog.getByRole('button', { name: '記録する', exact: true }).click();
        await expect(dialog).toContainText(note);
        expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        const download = page.waitForEvent('download');
        await dialog.getByRole('button', { name: 'テキストを保存' }).click();
        const file = await download;
        const { readFile } = await import('node:fs/promises');
        const content = await readFile(await file.path(), 'utf8');
        expect(content).toContain(note);
        expect(content).toContain('通学時間にも注目');
        expect(content).not.toContain('探究の問い　undefined');
        expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(note);
        await page.goto('/#lesson=standard');
        await expect(dialog).toHaveCount(0);
        await page.goto('/#lesson=decision');
        await page.getByRole('button', { name: '探究ノート', exact: true }).click();
        await expect(dialog.getByRole('button', { name: /記録を見る/ })).toHaveCount(0);
        await expect(dialog.getByLabel('探究の問い')).toHaveValue('');
    });
}

test('方針を選び直しても書いた計画を失わず、保存は選択した方針だけ', async ({ page }) => {
    const dialog = await judge(page);
    await dialog.getByRole('radio', { name: '追加調査' }).check();
    await dialog.getByLabel('追加調査の計画').fill('放課後に聞き取り');
    await dialog.getByRole('radio', { name: '終了' }).check();
    await dialog.getByLabel('問いへの答えと終了する理由').fill('先に終了した場合の草稿');
    await dialog.getByRole('radio', { name: '追加調査' }).check();
    await expect(dialog.getByLabel('追加調査の計画')).toHaveValue('放課後に聞き取り', { timeout: 1200 });
    await dialog.getByRole('button', { name: '記録する' }).click();
    await expect(dialog).toContainText('放課後に聞き取り');
    await expect(dialog).not.toContainText('先に終了した場合の草稿');
});

test('両群で結果表とAI用テキストが一致し、初案は送信用テキストや別データに入らない', async ({ page }) => {
    await start(page, '#lesson=standard');
    await correlation(page);
    const matrix = page.locator('#correlation-table table');
    const original = await matrix.innerText();
    const panelLink = page.getByRole('button', { name: '探究ノートで助言を検討する' });
    const copyPrompt = async () => {
        await page.evaluate(() => {
            delete document.body.dataset.copiedPrompt;
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText: async (text: string) => { document.body.dataset.copiedPrompt = text; } }
            });
        });
        await page.locator('#ai-copy-context-btn').click();
        await page.waitForFunction(() => document.body.dataset.copiedPrompt);
        return page.locator('body').getAttribute('data-copied-prompt');
    };
    await page.locator('#ai-assist-toggle').click();
    await expect(panelLink).toHaveCount(0);
    const originalPrompt = await copyPrompt();
    expect(originalPrompt).toContain('睡眠時間');
    await page.goto('/#lesson=decision');
    await panelLink.click();
    const notebook = page.getByRole('dialog', { name: '探究ノート' });
    await notebook.getByLabel('探究の問い').fill('手元だけの問い');
    await notebook.getByLabel('助言を読む前の見通し').fill('本人だけの見通し');
    await notebook.getByRole('button', { name: '見通しを残す' }).click();
    await notebook.getByLabel('AIの助言の要点').fill('手元だけの助言');
    await page.keyboard.press('Escape');
    expect(await copyPrompt()).toEqual(originalPrompt);
    expect(await matrix.innerText()).toEqual(original);
    await page.locator('#ai-assist-close').click();
    await page.locator('#analysis-header .btn-back').click();
    await page.locator('#main-data-file').setInputFiles(path.join(__dirname, '../datasets/demo_all_analysis.csv'));
    await page.locator('.feature-card[data-analysis="eda"]').click();
    await expect(page.locator('#eda-summary-stats')).toBeVisible();
    await page.getByRole('button', { name: '探究ノート', exact: true }).click();
    await expect(notebook.getByLabel('探究の問い')).toHaveValue('');
    await expect(notebook.getByLabel('助言を読む前の見通し')).toHaveValue('');
});

test.describe('初学者モードの授業', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('デモの相関表から問いを残せる。問いの変更時には古い助言を混ぜない', async ({ page }) => {
        await start(page, '#lesson=decision');
        await page.locator('#load-demo-btn').click();
        await page.locator('.demo-option-btn[data-demo="highschool_life_demo.csv"]').click();
        await page.locator('#guided-panel input[name="guided-purpose"][value="relation"]').check();
        for (const variable of ['スマホ時間', '睡眠時間']) {
            await page.locator('#guided-panel [data-guided-multi="relationVars"][value="' + variable + '"]').check();
        }
        await page.locator('#guided-run-btn').click();
        await expect(page.locator('#correlation-table table')).toBeVisible();
        const open = page.getByRole('button', { name: '探究ノート', exact: true });
        const notebook = page.getByRole('dialog', { name: '探究ノート' });
        await open.click();
        await notebook.getByLabel('探究の問い').fill('最初の問い');
        await notebook.getByLabel('助言を読む前の見通し').fill('予想');
        await notebook.getByRole('button', { name: '見通しを残す' }).click();
        await notebook.getByLabel('AIの助言の要点').fill('前の問いへの助言');
        await page.keyboard.press('Escape');
        await page.locator('#ai-assist-toggle').click();
        await page.locator('#ai-research-purpose').fill('新しい問い');
        await page.locator('#ai-assist-close').click();
        page.once('dialog', confirmation => confirmation.dismiss());
        await open.click();
        await expect(notebook).toBeHidden();
        page.once('dialog', confirmation => confirmation.accept());
        await open.click();
        await expect(notebook.getByLabel('探究の問い')).toHaveValue('新しい問い');
        await expect(notebook.getByLabel('助言を読む前の見通し')).toHaveValue('');
        await notebook.getByLabel('助言を読む前の見通し').fill('新しい予想');
        await notebook.getByRole('button', { name: '見通しを残す' }).click();
        await expect(notebook.getByLabel('AIの助言の要点')).toHaveValue('');
    });
});
