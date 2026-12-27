import { expect, test, type Page } from '@playwright/test';

const sample = 'grp,x,y,code\nA,1,,01\nB,2,20,1\nA,3,30,01\nB,4,40,1\n';

async function upload(page: Page, csv: string) {
    await page.goto('/');
    const input = page.locator('#main-data-file');
    await expect(input).toBeEnabled();
    await input.setInputFiles({ name: 'club.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('#summary-stats-container table')).toBeAttached();
}

async function preview(page: Page) {
    await page.locator('.feature-card[data-analysis="eda"]').click();
    await expect(page.locator('#eda-summary-stats')).toBeVisible();
    return previewCurrentAnalysis(page);
}

async function previewCurrentAnalysis(page: Page) {
    await page.locator('#ai-assist-toggle').click();
    await page.locator('.ai-context-settings summary').click();
    await page.locator('#ai-preview-context-btn').click();
    return JSON.parse(await page.locator('#ai-context-preview-json').textContent() || '{}');
}

test('CSV blanks are excluded from both AI summaries and the numeric quality check', async ({ page }) => {
    await upload(page, sample);
    const context = await preview(page);
    for (const stats of [context.summaryStatistics, context.datasetOverview.summaryStatistics]) {
        expect(stats.numeric).toContainEqual(expect.objectContaining({
            variable: 'y', n: 3, missing: 1, mean: 30, sd: 10, min: 20, median: 30, max: 40
        }));
    }
    expect(context.dataQualityChecks).toContainEqual(expect.objectContaining({
        item: '数値変数の欠損', message: expect.stringContaining('y は欠損率が 25.0%')
    }));
});

test('uploaded CSV keeps zero-padded codes distinct, with decimals and zero still numeric', async ({ page }) => {
    await upload(page, 'group,score\n01,0\n1,0.25\n01,0.5\n1,1.25\n');
    await expect(page.locator('#dataframe-container tbody tr td:first-child')).toHaveText(['01', '1', '01', '1']);
    const summaries = page.locator('#summary-stats-container tbody tr');
    await expect(summaries.first()).toContainText('カテゴリ');
    await expect(summaries.first().locator('td').last()).toHaveText('2');
    await expect(summaries.nth(1)).toContainText('数値');
    await expect(summaries.nth(1).locator('td').nth(3)).toHaveText('0.500');
});

async function prepareCorrelation(page: Page, csv: string) {
    await upload(page, csv);
    await page.locator('.feature-card[data-analysis="correlation"]').click();
    const picker = page.locator('#correlation-vars-container');
    for (const name of ['x', 'y']) {
        if (!await picker.locator('.multiselect-dropdown').isVisible()) {
            await picker.locator('.multiselect-input').click();
        }
        await picker.locator('.multiselect-option').filter({ hasText: name }).first().click();
    }
    await page.locator('body').click({ position: { x: 0, y: 0 } });
}

test('Pearson and Spearman show significance only between different variables', async ({ page }) => {
    await prepareCorrelation(page, 'x,y\n1,3\n2,6\n3,9\n4,12\n5,15\n6,18\n');
    await page.locator('#run-correlation-btn').click();
    for (const method of ['pearson', 'spearman']) {
        await page.locator(`[name="correlation-method"][value="${method}"]`).check();
        const rows = page.locator('#correlation-table tbody tr');
        await expect(rows.nth(0).locator('td').nth(1)).toHaveText('1.000');
        await expect(rows.nth(1).locator('td').nth(2)).toHaveText('1.000');
        await expect(rows.nth(0).locator('td').nth(2)).toContainText('1.000**');
    }
});

test('a constant among complete pairs blocks analysis even when both full columns vary', async ({ page }) => {
    await prepareCorrelation(page, 'x,y\n1,2\n1,3\n1,4\n2,\n,8\n');
    let warning = '';
    page.once('dialog', async dialog => {
        warning = dialog.message();
        await dialog.dismiss();
    });
    await page.locator('#run-correlation-btn').click();
    expect(warning).toContain('分散0');
    expect(warning).toContain('x × y');
    await expect(page.locator('#analysis-results')).toBeHidden();
});

test('correlation excludes nonfinite and missing values, retaining actual zeros and pair counts', async ({ page }) => {
    await page.goto('/');
    const results = await page.evaluate(async () => {
        const { calculateCorrelationMatrix } = await import('/js/analyses/correlation.js');
        const rows = [0, 1, 2, 3, '', '  ', null, Infinity, NaN].map((x, i) => ({ x, y: i, z: i > 0 ? 0.1 : '' }));
        const pairwise = calculateCorrelationMatrix(['x', 'y', 'z'], rows);
        const listwise = calculateCorrelationMatrix(['x', 'y', 'z'], rows, { useListwise: true });
        return {
            n: pairwise.nValues, listwiseN: listwise.nValues, r: pairwise.matrix[0][1],
            undefinedSelfTest: [pairwise.pValues, pairwise.pValuesSpearman, pairwise.ciLower, pairwise.ciUpperSpearman].every(m => Number.isNaN(m[0][0])),
            noConstantR: [pairwise.matrix, pairwise.matrixSpearman, pairwise.pValues, pairwise.pValuesSpearman].every(m => m[2].every(Number.isNaN))
        };
    });
    expect(results.n).toEqual([[4,4,3],[4,9,8],[3,8,8]]);
    expect(results.listwiseN).toEqual(Array(3).fill([3,3,3]));
    expect(results.r).toBeCloseTo(1);
    expect(results.undefinedSelfTest).toBe(true);
    expect(results.noConstantR).toBe(true);
});

test('beginners choose linear or monotone correlation by purpose and can compare methods', async ({ page }) => {
    await upload(page, 'x,y\n2,5\n4,15\n3,9\n1,2\n6,36\n5,26\n10,100\n20,400\n');
    await page.locator('.ui-mode-tab[data-ui-mode="beginner"]').click();
    await page.locator('input[name="guided-purpose"][value="relation"]').check();
    await expect(page.locator('.guided-guide')).toContainText('散布図');
    await expect(page.locator('.guided-guide')).not.toContainText('Shapiro-Wilk');
    await expect(page.locator('[name="guided-correlation-method"][value="pearson"]')).toBeChecked();
    await page.locator('[name="guided-correlation-method"][value="spearman"]').check();
    for (const name of ['x','y']) {
        await page.locator(`input[data-guided-multi="relationVars"][value="${name}"]`).check();
    }
    await page.locator('#guided-run-btn').click();
    const panel = page.locator('.guided-decision');
    await expect(panel).toHaveAttribute('data-guided-method', 'spearman');
    await expect(panel).toContainText('単調');
    await expect(panel).toContainText('散布図');
    await expect(panel).not.toContainText('正規分布');
    await expect(page.locator('[name="correlation-method"][value="spearman"]')).toBeChecked();
    await page.locator('[name="correlation-method"][value="pearson"]').check();
    await expect(panel).toHaveAttribute('data-guided-method', 'pearson');
    await expect(panel).toContainText('直線');
    const { analysis } = await previewCurrentAnalysis(page);
    expect(analysis.rationale.method).toContain('ピアソン');
    expect(analysis.rationale.reason).toContain('直線');
    expect(analysis.rationale.decisionRule).not.toContain('Shapiro-Wilk');
    expect(analysis.rationale.assumptionChecks).toEqual([
        { test: 'complete_pairs', target: 'x × y', n: 8 }
    ]);
});

test('the AI missingness threshold includes exactly 20% and an actual zero', async ({ page }) => {
    await upload(page, 'x,y\n0,10\n1,20\n ,30\n3,40\n4,50\n');
    const context = await preview(page);
    expect(context.summaryStatistics.numeric).toContainEqual(expect.objectContaining({
        variable: 'x', n: 4, missing: 1, mean: 2, min: 0
    }));
    expect(context.dataQualityChecks).toContainEqual(expect.objectContaining({
        item: '数値変数の欠損', message: expect.stringContaining('x は欠損率が 20.0%')
    }));
});

test('the factor score CSV importer also preserves codes when the scores are numeric', async ({ page }) => {
    await page.goto('/');
    await page.locator('.feature-card[data-analysis="factor_score"]').click();
    await page.locator('#fs-scale-file-input').setInputFiles({
        name: 'scale.csv', mimeType: 'text/csv',
        buffer: Buffer.from('設問名,因子名,反転\nQ1,確認,0\nQ2,確認,0\n')
    });
    await expect(page.locator('#fs-scale-preview table')).toBeVisible();
    await page.locator('#fs-data-file-input').setInputFiles({
        name: 'sample.CSV', mimeType: 'text/csv',
        buffer: Buffer.from('code,Q1,Q2\n01,,3\n1,2,4\n')
    });
    await expect(page.locator('#fs-data-preview tbody tr td:first-child')).toHaveText(['01', '1']);
    await expect(page.locator('#fs-data-preview th')).toHaveText(['code', 'Q1', 'Q2']);
    await page.locator('#fs-calculate-btn').click();
    await expect(page.locator('#fs-result tbody tr td:first-child')).toHaveText(['01', '1']);
    await expect(page.locator('#fs-result tbody tr td:last-child')).toHaveText(['3', '3']);
});

test('guided correlation rejects too few joint observations or a constant within a pair', async ({ page }) => {
    await page.goto('/');
    const decisions = await page.evaluate(async () => {
        const { selectCorrelationMulti } = await import('/js/utils/method_selector.js');
        const values = [1, 1, 1, 3, null].map((x, i) => ({ x, y: [2, 3, 4, null, 8][i], z: i }));
        const constant = selectCorrelationMulti(values, ['x', 'y', 'z'], 'spearman');
        values[0].x = null;
        return [constant, selectCorrelationMulti(values, ['x', 'y', 'z'], 'pearson')];
    });
    expect(decisions[0]).toMatchObject({ error: 'constant_var', column: 'x × y', columns: ['x'] });
    expect(decisions[1]).toMatchObject({ error: 'too_few_rows', column: 'x × y', n: 2 });
});

test('Excel zero-padded number formats preserve codes without rounding measured values', async ({ page }) => {
    await page.goto('/');
    const input = page.locator('#main-data-file');
    await expect(input).toBeEnabled();
    const bytes = await page.evaluate(() => {
        const { utils, write } = (window as any).XLSX;
        const workbook = utils.book_new();
        const sheet = utils.aoa_to_sheet([
            ['group', 'length', 'count'],
            [1, 1.125, 1.25],
            [1, 2.625, 3.75],
            ['01', 3.125, 2.25]
        ]);
        sheet.A2.z = '00';
        sheet.B2.z = '0.0';
        sheet.C2.z = '00'; // display rounds to 01, but the actual value is 1.25
        utils.book_append_sheet(workbook, sheet, 'Sheet1');
        return write(workbook, { bookType: 'xlsx', type: 'base64' });
    });
    await input.setInputFiles({
        name: 'codes.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(bytes, 'base64')
    });
    const preview = page.locator('#dataframe-container tbody tr');
    await expect(preview.locator('td:first-child')).toHaveText(['01', '1', '01']);
    await expect(preview.first().locator('td')).toHaveText(['01', '1.125', '1.25']);
    const summaries = page.locator('#summary-stats-container tbody tr');
    await expect(summaries.first()).toContainText('カテゴリ');
    await expect(summaries.first().locator('td').last()).toHaveText('2');
    await expect(summaries.nth(1)).toContainText('数値');
    await expect(summaries.nth(2)).toContainText('数値');
});

test('merging keeps columns with a blank first cell and never matches missing IDs', async ({ page }) => {
    await page.goto('/');
    await page.locator('.feature-card[data-analysis="data_merge"]').click();
    for (const [i, csv] of [
        'ID,x\n,A\n01,B\n1,C\n',
        'ID,y\n,D\n1,E\n01,F\n'
    ].entries()) {
        await page.locator('#merge-file' + (i + 1) + '-input').setInputFiles({
            name: 'merge.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)
        });
    }
    await expect(page.locator('#merge-preview1 th')).toHaveText(['ID', 'x']);
    await page.locator('#merge-key-column').selectOption('ID');
    await page.locator('#merge-join-type').selectOption('inner');
    await page.locator('#run-merge-btn').click();
    await expect(page.locator('#merge-result tbody td')).toHaveText(['01', 'B', 'F', '1', 'C', 'E']);
    await page.locator('#merge-join-type').selectOption('outer');
    await page.locator('#run-merge-btn').click();
    await expect(page.locator('#merge-result tbody tr')).toHaveCount(4);
});

test('CSVの16桁の識別子を丸めて同じ値にしない', async ({ page }) => {
    await upload(page, 'id,x\n9007199254740992,1\n9007199254740993,2\n');
    await expect(page.locator('#dataframe-container tbody td:first-child')).toHaveText([
        '9007199254740992', '9007199254740993'
    ]);
});

test('小標本の順位相関は同順位を含めて両側の並べ替え確率を返す', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#main-data-file')).toBeEnabled();
    const p = await page.evaluate(async () => {
        const { calculateCorrelationMatrix } = await import('/js/analyses/correlation.js');
        return [[1,2,3], [1,2,3,4], [1,1,2,2], [1,2,3,4,5,6], [0,1,2,3,4,5,6,7,8]].map(values => {
            const result = calculateCorrelationMatrix(['x','y'], values.map(x => ({ x, y: x*x })));
            return result.pValuesSpearman[0][1];
        });
    });
    expect(p).toEqual([2/6, 2/24, 2/6, 2/720, 2/362880]);
});

test('Shift_JISの異なるIDは同一の文字化けに変換されない', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#main-data-file')).toBeEnabled();
    const ids = await page.evaluate(async () => {
        const { readUploadedFile } = await import('/js/utils/data_input.js');
        return Promise.all([[0x90,0xec],[0x8d,0x82]].map(async bytes => {
            const file = new File(['ID,x\n',Uint8Array.from(bytes),',1\n'], 'example.csv');
            return (await readUploadedFile(file))[0].ID;
        }));
    });
    expect(ids).toEqual(['川','高']);
    await page.locator('#main-data-file').setInputFiles({
        name:'test.csv', mimeType:'text/csv', buffer:Buffer.concat([
            Buffer.from('ID,x\n'), Buffer.from([0x90,0xec]), Buffer.from(',1\n'),
            Buffer.from([0x8d,0x82]), Buffer.from(',2\n')
        ])
    });
    await expect(page.locator('#dataframe-container tbody tr td:first-child')).toHaveText(['川', '高']);
});

test('散布図にも1001件目の外れ値を含める', async ({ page }) => {
    const rows = Array.from({ length: 1000 }, (_, i) => [i % 10, Math.floor(i / 10) % 10].join(','));
    await prepareCorrelation(page, ['x,y', ...rows, '10000,10000'].join('\n'));
    await page.locator('#run-correlation-btn').click();
    await page.waitForSelector('#scatter-matrix svg');
    const last = await page.locator('#scatter-matrix').evaluate((el: any) => {
        const trace = el.data.find((t: any) => t.mode === 'markers');
        return [trace.x.at(-1), trace.y.at(-1)];
    });
    expect(last).toEqual([10000,10000]);
});

test('ファイル形式が違うときは前の表を維持し、選び直すと警告を解除する', async ({page}) => {
    await page.setViewportSize({ width: 360, height: 770 });
    await upload(page, sample);
    const input = page.locator('#main-data-file');
    const warning = page.locator('#data-load-error');
    const source = page.locator('#main-file-info dd').first();
    await input.setInputFiles({ name: 'new.txt', mimeType: 'text/plain', buffer: Buffer.from('x,y\n8,2\n') });
    await expect(warning).toContainText('CSV');
    await expect(warning).toContainText('club.csv');
    await expect(source).toHaveText('club.csv');
    await input.setInputFiles({ name: 'empty.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y\n') });
    await expect(warning).toContainText('2行目');
    await expect(source).toHaveText('club.csv');
    await input.setInputFiles({ name: 'new.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y\n8,2\n') });
    await expect(source).toHaveText('new.csv');
    await expect(warning).toBeHidden();
    await expect(input).toHaveValue('');
});
