import { expect, test, type Page } from '@playwright/test';

// A blank score, a missing group and non-overlapping absences. No real respondents.
const survey = `ID,組,事前,事後,満足度,感想
01,1,10,11,1,"Yes, I do"
02,1,11,14,2,面白い
03,1,13,,,"No, thanks"
04,B,16,18,2,難しい
05,B,,88,3,
06,B,15,19,4,よかった
07,,99,99,5,欠席`;

test.use({ storageState: { cookies: [], origins: [] } });

async function load(page: Page, csv = survey) {
    await page.goto('/');
    await page.locator('#main-data-file:enabled').setInputFiles({
        name: 'survey.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)
    });
    await expect(page.locator('#summary-stats-container table')).toBeAttached();
}

const choose = (page: Page, name: string, value: string) =>
    page.locator(`[name="guided-${name}"][value="${value}"]`).check();
const pick = (page: Page, name: string, value: string) =>
    page.locator(`[data-guided-multi="${name}"][value="${value}"]`).check();

async function captureCopy(page: Page) {
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true,
            value: { writeText: async (text: string) => { (window as any).surveyCopy = text; } } });
    });
}

async function independent(page: Page, variable: string) {
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'independent');
    await page.selectOption('#guided-groupVar', '組');
    await pick(page, 'valueVars', variable);
}

test('欠損と同順位のある2群でU・有効数・p値が報告表と図に一致する', async ({ page }) => {
    await load(page);
    await independent(page, '満足度');
    await page.click('#guided-run-btn');
    await expect(page.locator('.guided-decision')).toHaveAttribute('data-guided-method', 'mann_whitney');
    // Pooled ranks [1,2.5,2.5,4,5]. U=0.5. Two of ten allocations are in the lower tail.
    for (const selector of ['#test-results-table', '#mw-apa-table']) {
        const row = page.locator(selector + ' tbody tr').first();
        await expect(row.locator('td').nth(-2)).toHaveText(/^0\.5\D/);
        await expect(row).toContainText('0.400');
        await expect(row).toContainText('2 / 3');
        await expect(page.locator(selector)).toContainText('N=5');
    }
    await expect(page.locator('#interpretation-content')).toContainText('0.400');
    await expect(page.locator('.sample-size-block')).toContainText('N = 5');
    await expect(page.locator('#test-results-table')).toContainText('並べ替え');
    await expect.poll(() => page.locator('#plot-0').evaluate((el: any) => el.data?.map((t: { y: number[] }) => t.y)))
        .toEqual([[1, 2], [2, 3, 4]]);
});

test('同じ行の5組で平均を比較し、順位で再検討すると差ゼロ1組を区別する', async ({ page }) => {
    await load(page);
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'paired');
    for (const col of ['事前', '事後']) await page.check(`[data-guided-paired="${col}"]`);
    await page.locator('#guided-run-btn').press('Enter');
    await expect(page.locator('.guided-decision')).toHaveAttribute('data-guided-method', 'paired_t');
    const row = page.locator('#test-results-table tbody tr').first();
    await expect(row).toContainText('30.20');
    await expect(row).toContainText('32.20');
    await expect(row).toContainText('0.047');
    await expect(row).toContainText('[-3.96, -0.04]');
    await expect(page.locator('.sample-size-block')).toContainText('N = 5');
    await expect(page.locator('#ttest-paired-apa tbody td').last()).toHaveText('5');
    await page.locator('[data-guided-alternative]').click();
    await expect(page.locator('#wilcoxon-apa-table')).toContainText('0.125');
    await expect(page.locator('#wilcoxon-apa-table')).toContainText('5 / 4');
    await expect(page.locator('#interpretation-content')).toContainText('0.125');
});

test('同じ数値でも、順序を選ぶと平均検定に進まず、AIの根拠も順位でそろう', async ({ page }) => {
    await load(page, '組,評価,感想\n1,1,よい\n1,2,また\n1,3,普通\nB,3,楽しい\nB,4,賛成\nB,5,まあまあ');
    await independent(page, '評価');
    await expect(page.locator('#guided-groupVar')).not.toContainText('感想');
    await choose(page, 'scale', 'ordinal');
    await expect(page.locator('#guided-sample')).toContainText('6行中6行');
    await page.click('#guided-run-btn');
    await expect(page.locator('.guided-decision')).toHaveAttribute('data-guided-method', 'mann_whitney');
    await expect(page.locator('.guided-decision')).not.toContainText('正規分布');
    await expect(page.locator('[data-guided-alternative]')).toHaveCount(0);
    await expect(page.locator('#mw-apa-table')).toContainText('0.200');
    await expect(page.locator('#mw-apa-table')).toContainText('Mean Rank');
    await expect(page.locator('#mw-apa-table')).not.toContainText('SD');
    await page.click('#ai-assist-toggle');
    await page.locator('.ai-context-settings > summary').click();
    await page.click('#ai-preview-context-btn');
    const preview = await page.locator('#ai-context-preview-json').innerText();
    const rationale = JSON.parse(preview).analysis.rationale;
    expect(rationale.variables.scale).toBe('ordinal');
    expect(rationale.decisionRule).toContain('順序');
    expect(preview).not.toContain('まあまあ');

    // A manual change must not attach the original rationale to a new run.
    await page.selectOption('#group-var', { index: 0 });
    await expect(page.locator('.guided-decision')).toHaveCount(0);
    await page.selectOption('#group-var', '組');
    await page.click('#run-u-test-btn');
    await page.click('#ai-preview-context-btn');
    const next = JSON.parse(await page.locator('#ai-context-preview-json').innerText());
    expect(next.analysis.rationale.selectionMode).toBe('manual');
});

test('同じ人の段階評価は上昇・同じ・低下を数え、選び直したら集計を消す', async ({ page }) => {
    await load(page, '事前,事後\n1,2\n3,3\n5,4\n2,5\n,4\n2,');
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'paired');
    await choose(page, 'scale', 'ordinal');
    for (const name of ['事前','事後']) await page.check(`[data-guided-paired="${name}"]`);
    await page.locator('#guided-run-btn').press('Enter');
    const result = page.locator('#guided-directions');
    await expect(result).toContainText('6行中4行');
    await expect(result.locator('tbody td')).toHaveText(['2', '1', '1']);
    await page.uncheck('[data-guided-paired="事後"]');
    await expect(result).toBeHidden();
    await expect(result.locator('table,button')).toHaveCount(0);
    await expect(page.locator('#guided-run-btn')).toBeDisabled();
});

test('相関の組別の件数が表・散布図・コピー・AIの資料でそろう', async ({ page }) => {
    await load(page);
    await choose(page, 'purpose', 'relation');
    for (const v of ['事前','事後','満足度']) await pick(page, 'relationVars', v);
    await page.click('#guided-run-btn');
    const matrix = page.locator('#correlation-table tbody tr');
    await expect(matrix.nth(0).locator('td').nth(3)).toContainText('0.774');
    await expect(matrix.nth(0).locator('td').nth(3)).toContainText('n = 5');
    await expect(matrix.nth(1).locator('td').nth(3)).toContainText('n = 6');
    await expect(page.locator('#correlation-table')).toContainText('四捨五入');
    const plot = page.locator('#scatter-matrix');
    await expect.poll(() => plot.evaluate((el: any) => el.data?.filter((t: { mode: string }) => t.mode === 'markers')
        .map((t: { x: number[] }) => t.x.length))).toEqual([5, 5, 6]);
    await expect(page.locator('#interpretation-content')).toContainText('原因');
    await captureCopy(page);
    await page.locator('#corr-apa-table_container .copy-table-btn').click();
    expect(await page.evaluate(() => (window as any).surveyCopy)).toMatch(/0\.69\s+\(n = 6\)/);
    await page.click('#ai-assist-toggle');
    await page.locator('.ai-context-settings > summary').click();
    await page.click('#ai-preview-context-btn');
    const context = JSON.parse(await page.locator('#ai-context-preview-json').innerText());
    expect(context.analysis.rationale.assumptionChecks.map((c: { n: number }) => c.n)).toEqual([5, 5, 6]);
    expect(context.analysisResultTables[0].rows[1][3]).toContain('n = 6');
});

test('記述のある行と群別集計に使える行を区別する', async ({ page }) => {
    await load(page);
    await page.locator('#guided-text').press('Enter');
    await expect(page.locator('#text-var')).toHaveValue('感想');
    await page.selectOption('#category-var', '組');
    await page.click('#run-text-btn');
    await expect(page.locator('#overall-results .tm-section-title').first()).toContainText('N=6');
    await expect(page.locator('#tm-response-counts')).toContainText('群別集計は5件');
    await expect(page.locator('#tm-response-counts')).toContainText('空欄1件');
});

test('3群の複数の設問で最初の列の人数を使い回さない', async ({ page }) => {
    await load(page, '組,評価,興味\n01,1,1\n01,2,3\n01,,5\n1,2,2\n1,4,3\n1,3,\nB,3,1\nB,5,2\nB,4,3\n,5,5');
    await independent(page, '評価');
    await pick(page, 'valueVars', '興味');
    await choose(page, 'scale', 'ordinal');
    await page.locator('#guided-run-btn').click();
    await expect(page.locator('.guided-decision')).toHaveAttribute('data-guided-method', 'kruskal');
    const rows = page.locator('#kw-apa-table tbody tr');
    await expect(rows.nth(0)).toContainText('2 / 3 / 3');
    await expect(rows.nth(1)).toContainText('3 / 2 / 3');
    await expect(rows.nth(0).locator('td').nth(-4)).toHaveText('4.36');
    await expect(rows.nth(1).locator('td').nth(-4)).toHaveText('0.64');
    await expect(rows.nth(0).locator('td').nth(-2)).toHaveText('0.113');
    await expect(rows.nth(1).locator('td').nth(-2)).toHaveText('0.728');
});

test('差が全て0なら検定を止め、段階の順序だけなら同じ件数を確認できる', async ({ page }) => {
    await load(page, '事前,事後\n2,2\n4,4\n3,3\n1,');
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'paired');
    for (const name of ['事前', '事後']) await page.check(`[data-guided-paired="${name}"]`);
    await expect(page.locator('#guided-run-btn')).toBeDisabled();
    await expect(page.locator('#guided-run-status')).toContainText('全て差が0');
    await choose(page, 'scale', 'ordinal');
    await page.click('#guided-run-btn');
    await expect(page.locator('#guided-directions tbody td')).toHaveText(['0', '3', '0']);
});

test('予測式の当てはまりを未使用データの精度や因果と取り違えない', async ({ page }) => {
    await load(page);
    await choose(page, 'purpose', 'predict');
    await page.selectOption('#guided-y', '事後');
    await pick(page, 'predictors', '事前');
    await expect(page.locator('#guided-sample')).toContainText('7行中5行');
    await page.click('#guided-run-btn');
    const content = page.locator('#analysis-content');
    await expect(content).toContainText('y = 0.972x + 2.849');
    await expect(content).toContainText('原因と結果は決められません');
    await expect(content).toContainText('式を作るのに使わなかったデータ');
    await page.click('#ai-assist-toggle');
    await page.locator('.ai-context-settings > summary').click();
    await page.click('#ai-preview-context-btn');
    const context = JSON.parse(await page.locator('#ai-context-preview-json').innerText());
    expect(context.analysis.rationale.decisionRule).toContain('未使用データ');
});

test('3回測定でゼロ差とHolm補正を結果表・報告表・解釈で区別する', async ({ page }) => {
    await load(page, '事前,事後,追跡\n1,2,1\n2,3,2\n3,4,3\n4,5,4\n5,6,4\n6,7,5\n100,100,99');
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'paired');
    for (const name of ['事前', '事後', '追跡']) await page.check(`[data-guided-paired="${name}"]`);
    await page.click('#guided-run-btn');
    await expect(page.locator('.guided-decision')).toHaveAttribute('data-guided-method', 'wilcoxon_multi');
    // Raw p = [2/64, 2/8, 2/128]. Holm in the original order = [.0625, .25, .046875].
    for (const id of ['test-results-table', 'wilcoxon-multi-apa-table', 'posthoc-results-container']) {
        const first = page.locator('#' + id + ' tbody tr').first();
        await expect(first).toContainText('7 / 6');
        await expect(first).toContainText('0.031');
        await expect(first).toContainText('0.063');
    }
    await expect(page.locator('#interpretation-content li').first()).toContainText('0.063');
    await expect(page.locator('#interpretation-content li').last()).toContainText('0.047');
});

test('スマホで群の選び直しからU検定の結果・コピーまで進める', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    await choose(page, 'purpose', 'compare');
    await choose(page, 'design', 'independent');
    await choose(page, 'scale', 'ordinal');
    await page.selectOption('#guided-groupVar', '事前');
    await pick(page, 'valueVars', '満足度');
    await expect(page.locator('#guided-run-btn')).toBeDisabled();
    await page.selectOption('#guided-groupVar', '組');
    await page.locator('#guided-run-btn').press('Enter');
    const table = page.locator('#test-results-table .mw-results');
    await expect(table).toContainText('0.400');
    expect(await table.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await captureCopy(page);
    await page.locator('#mw-apa-table_container .copy-table-btn').click();
    const copied = await page.evaluate(() => (window as any).surveyCopy);
    expect(copied).toMatch(/2 \/ 3[\s\S]*0\.400[\s\S]*0\.5/);
});
