import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

async function savedCsv(page: Page, selector: string) {
    await page.locator(selector.replace('download-btn', 'format-select')).selectOption('csv');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
    return (await readFile(await download.path(), 'utf8')).replace(/^\uFEFF/, '').trim();
}

async function openApp(page: Page) {
    const messages: string[] = [];
    page.on('dialog', async dialog => {
        messages.push(dialog.message());
        await dialog.dismiss();
    });
    await page.goto('/');
    await expect(page.locator('#main-data-file')).toBeEnabled({ timeout: 30000 });
    return messages;
}

async function uploadWorkbook(page: Page, rows: unknown[][]) {
    const base64 = await page.evaluate(values => {
        const { utils, write } = (window as any).XLSX;
        const workbook = utils.book_new();
        utils.book_append_sheet(workbook, utils.aoa_to_sheet(values), 'Sheet1');
        return write(workbook, { bookType: 'xlsx', type: 'base64' });
    }, rows);
    await page.locator('#main-data-file').setInputFiles({
        name: 'mixed.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(base64, 'base64')
    });
    await expect(page.locator('#summary-stats-container table')).toBeAttached();
}

test.describe('Excelの数値と文字が混在する群', () => {
    test('数値の1と文字の1を同じ群として分散分析する', async ({ page }) => {
        await openApp(page);
        const rows: unknown[][] = [['組', '点']];
        for (let i = 0; i < 8; i++) rows.push([1, 50 + i * 2], ['1', 70 + i], ['2A', 60 + i * 3], ['3A', 55 + i]);
        await uploadWorkbook(page, rows);

        await page.locator('.ui-mode-tab[data-ui-mode="beginner"]').click();
        await page.locator('input[name="guided-purpose"][value="compare"]').check();
        await page.locator('input[name="guided-design"][value="independent"]').check();
        await page.locator('.guided-variable-layout select').first().selectOption('組');
        await page.locator('.guided-variable-layout input[type="checkbox"][value="点"]').check();
        await page.locator('#guided-run-btn').click();

        const source = page.locator('#analysis-results table').filter({ hasText: '変動要因' }).first();
        // SciPy f_oneway: F(2, 29) = 4.896596858638744, p = .014716878697714
        await expect(source.locator('tbody tr').nth(0).locator('td').nth(2)).toHaveText('2');
        await expect(source.locator('tbody tr').nth(0).locator('td').nth(4)).toHaveText('4.90');
        await expect(source.locator('tbody tr').nth(1).locator('td').nth(2)).toHaveText('29');
    });

    test('01と1、欠損、数値列の扱いは変えない', async ({ page }) => {
        await openApp(page);
        const result = await page.evaluate(() => {
            const rows: any[] = [[1, 1, 1], ['1', '2', 1.5], ['01', 3, null], [null, null, 2], ['A', 4, 3], [NaN, 5, 4]]
                .map(([code, score, value]) => ({ code, score, value }));
            const types = (window as any).analyzeDataCharacteristics(rows);
            return {
                codes: rows.slice(0, 5).map(row => row.code), nan: Number.isNaN(rows[5].code),
                scores: rows.map(row => row.score), values: rows.map(row => row.value), types
            };
        });
        expect(result.codes).toEqual(['1', '1', '01', null, 'A']);
        expect(result.nan).toBe(true);
        expect(result.scores).toEqual([1, 2, 3, null, 4, 5]);
        expect(result.values).toEqual([1, 1.5, null, 2, 3, 4]);
        expect(result.types.numericColumns).toEqual(['score', 'value']);
        expect(result.types.categoricalColumns).toContain('code');
    });
});

test.describe('因子得点の入力確認', () => {
    async function calculate(page: Page, scale: string, answers: string, points = '5') {
        await page.locator('#fs-scale-file-input').setInputFiles(csv('scale.csv', '設問名,因子名,反転\n' + scale));
        await expect(page.locator('#fs-scale-file-name')).toContainText('scale.csv');
        await expect(page.locator('#fs-scale-preview tbody tr')).toHaveCount(scale.trim().split('\n').length);
        await page.locator('#fs-data-file-input').setInputFiles(csv('answers.csv', answers));
        await expect(page.locator('#fs-data-preview tbody tr')).toHaveCount(answers.trim().split('\n').length - 1);
        await page.locator('#fs-n-scale').fill(points);
        await page.locator('#fs-calculate-btn').click();
    }

    test('件法を小数で指定したり回答を差し替えたりした場合は古い得点を保存できない', async ({ page }) => {
        const messages = await openFactorScores(page);
        await calculate(page, 'Q1,A,1\n', 'ID,Q1\na,2\n');
        await expect(page.locator('#fs-download-btn')).toBeVisible();
        const scale = page.locator('#fs-n-scale');
        await scale.fill('5.5');
        await page.locator('#fs-calculate-btn').click();
        await expect.poll(() => messages[0]).toContain('整数');
        await expect(page.locator('#fs-download-btn')).toBeHidden();
        await scale.fill('7');
        await page.locator('#fs-calculate-btn').click();
        await expect(page.locator('#fs-result tbody td').last()).toHaveText('6');
        await page.locator('#fs-data-file-input').setInputFiles(csv('other.csv', 'ID,Q1\nb,4\n'));
        await expect(page.locator('#fs-data-file-name')).toContainText('other.csv');
        await expect(page.locator('#fs-download-btn')).toBeHidden();
        await expect(page.locator('#fs-result-section')).toBeHidden();
        await page.locator('#fs-calculate-btn').click();
        await expect(page.locator('#fs-result tbody td')).toHaveText(['b','4']);
    });

    test('因子名にカンマがあっても結果を1列として保存する', async ({ page }) => {
        await openFactorScores(page);
        await calculate(page, 'Q1,"意欲,関心<A>",0\n', 'ID,Q1\nAA,5\n');
        await expect(page.locator('#fs-summary')).toContainText('意欲,関心<A>');
        expect(await savedCsv(page, '#fs-download-btn')).toContain('"意欲,関心<A>_因子得点"');
    });

    async function openFactorScores(page: Page) {
        const messages = await openApp(page);
        await page.locator('.feature-card[data-analysis="factor_score"]').click();
        await expect(page.locator('#fs-upload-scale')).toBeVisible();
        return messages;
    }

    test('件法の範囲外の回答は場所を示して止め、直前の結果も隠す', async ({ page }) => {
        const messages = await openFactorScores(page);
        const answers = 'ID,Q1,Q2\na,6,7\nb,2,1\n';
        await calculate(page, 'Q1,A,0\nQ2,A,1\n', answers, '7');
        await expect(page.locator('#fs-result tbody tr td:last-child')).toHaveText(['3.5', '4.5']);
        await page.locator('#fs-n-scale').fill('5');
        await page.locator('#fs-calculate-btn').click();
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('1〜5');
        expect(messages[0]).toContain('Q1');
        expect(messages[0]).toContain('2行目');
        expect(messages[0]).toContain('6');
        await expect(page.locator('#fs-result-section')).toBeHidden();
        await expect(page.locator('#fs-download-section')).toBeHidden();
    });

    test('無回答コード99を平均に含めない', async ({ page }) => {
        const messages = await openFactorScores(page);
        await calculate(page, 'Q1,A,0\nQ2,A,1\n', 'ID,Q1,Q2\na,99,3\n');
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('99');
        await expect(page.locator('#fs-result-section')).toBeHidden();
    });

    test('不明な反転記号は計算せず、行と値を示す', async ({ page }) => {
        const messages = await openFactorScores(page);
        await calculate(page, 'Q1,A,\nQ2,A,○\n', 'ID,Q1,Q2\na,5,1\n');
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('反転');
        expect(messages[0]).toContain('Q2');
        expect(messages[0]).toContain('○');
        await expect(page.locator('#fs-result-section')).toBeHidden();
    });

    test('共有項目は、反転の向きが違っても両方の因子で使い、空欄は除く', async ({ page }) => {
        const messages = await openFactorScores(page);
        await calculate(page, 'Q1,A,0\nQ2,A,0\nQ2,B,1\n', 'ID,Q1,Q2\na,5,1\nb,4,\nc,,\n');
        await expect(page.locator('#fs-result th')).toHaveText(['ID', 'A_因子得点', 'B_因子得点']);
        await expect(page.locator('#fs-result tbody td')).toHaveText(['a', '3', '5', 'b', '4', '', 'c', '', '']);
        expect(messages).toEqual([]);
    });

    test('同じ因子に同じ設問を重ねた場合は止める', async ({ page }) => {
        const messages = await openFactorScores(page);
        await calculate(page, 'Q1,A,1\nQ1,A,1\n', 'ID,Q1\na,5\n');
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('Q1');
        await expect(page.locator('#fs-result-section')).toBeHidden();
    });
});

test.describe('データ結合で値と行を失わない', () => {
    async function openMerge(page: Page, first: string, second: string) {
        const messages = await openApp(page);
        await page.locator('.feature-card[data-analysis="data_merge"]').click();
        await page.locator('#merge-file1-input').setInputFiles(csv('first.csv', first));
        await expect(page.locator('#merge-preview1 table')).toBeVisible();
        await page.locator('#merge-file2-input').setInputFiles(csv('second.csv', second));
        await page.locator('#merge-key-column').selectOption('ID');
        return messages;
    }

    test('結合元を選び直した時点で旧結果が消え、読込失敗時も前のファイルで結合しない', async ({ page }) => {
        const messages = await openMerge(page, 'ID,x\nA,50\n', 'ID,y\nA,70\n');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-download-btn')).toBeVisible();
        await page.locator('#merge-file2-input').setInputFiles(csv('new.csv', 'ID,y\nA,80\n'));
        await expect(page.locator('#merge-file2-name')).toContainText('new.csv');
        await expect(page.locator('#merge-download-btn')).toBeHidden();
        await page.locator('#merge-key-column').selectOption('ID');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody td')).toHaveText(['A','50','80']);
        await page.locator('#merge-file1-input').setInputFiles(csv('empty.csv','ID,x\n'));
        await expect.poll(() => messages.length).toBe(1);
        await expect(page.locator('#run-merge-btn')).toBeHidden();
        await expect(page.locator('#merge-download-btn')).toBeHidden();
        await expect(page.locator('#merge-file1-info')).toBeHidden();
        await expect(page.locator('#merge-file2-info')).toBeVisible();
    });

    test('結合結果は列名と値のカンマ・引用符を保つ', async ({ page }) => {
        await openMerge(page, 'ID,"点,前"\nA,50\n', 'ID,"評""価"\nA,"B,C<A>"\n');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody')).toContainText('B,C<A>');
        expect(await savedCsv(page, '#merge-download-btn')).toBe('ID,"点,前","評""価"\nA,50,"B,C<A>"');
    });

    test('接尾辞が同じなら止めて再設定を案内し、直せば両方の値を残す', async ({ page }) => {
        const messages = await openMerge(page, 'ID,点\n1,50\n2,60\n', 'ID,点\n1,90\n2,80\n');
        await page.locator('#merge-suffix1').fill('後');
        await page.locator('#merge-suffix2').fill('後');
        await page.locator('#run-merge-btn').click();
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('点_後');
        expect(messages[0]).toContain('サフィックス');
        await expect(page.locator('#merge-result-section')).toBeHidden();
        await page.locator('#merge-suffix1').fill('前');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result th')).toHaveText(['ID', '点_前', '点_後']);
        await expect(page.locator('#merge-result tbody td')).toHaveText(['1', '50', '90', '2', '60', '80']);
    });

    test('元からある列名との衝突でも止め、古い結果を残さない', async ({ page }) => {
        const messages = await openMerge(page, 'ID,点,点_2\n1,50,55\n', 'ID,点\n1,90\n');
        await page.locator('#merge-suffix2').fill('後');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody td')).toHaveText(['1', '55', '50', '90']);
        await page.locator('#merge-suffix2').fill('2');
        await page.locator('#run-merge-btn').click();
        await expect.poll(() => messages.length).toBe(1);
        expect(messages[0]).toContain('点_2');
        await expect(page.locator('#merge-result-section')).toBeHidden();
        await expect(page.locator('#merge-download-section')).toBeHidden();
    });

    test('キーの前後の空白を除いて結合し、01と1は区別する', async ({ page }) => {
        await openMerge(page, 'ID,x\nA01 ,5\n01,6\n1,7\n', 'ID,y\n　A01,9\n1,8\n01,4\n');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody td')).toHaveText(['A01', '5', '9', '01', '6', '4', '1', '7', '8']);
        await expect(page.locator('#merge-check')).toContainText('すべての行を対応付けました');
    });

    test('不一致と空欄のIDを、ファイルごとの件数と扱いで示す', async ({ page }) => {
        await openMerge(page, 'ID,x\n1,5\n2,6\n,7\n', 'ID,y\n1,9\n3,8\n4,4\n');
        const check = page.locator('#merge-check');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody tr')).toHaveCount(1);
        await expect(check).toContainText('ファイル1: 2行（ID: 2、IDが空欄: 1行）は結果に含まれません');
        await expect(check).toContainText('ファイル2: 2行（ID: 3, 4）は結果に含まれません');
        await page.locator('#merge-join-type').selectOption('left');
        await page.locator('#run-merge-btn').click();
        await expect(check).toContainText('ファイル1: 2行（ID: 2、IDが空欄: 1行）は相手の列を空欄にして残しました');
        await expect(check).toContainText('ファイル2: 2行（ID: 3, 4）は結果に含まれません');
        await page.locator('#merge-join-type').selectOption('outer');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody tr')).toHaveCount(5);
        await expect(check).not.toContainText('含まれません');
        await page.locator('[data-locale="en"]').click();
        await expect(check).toContainText('File 2: 2 rows');
        await page.locator('[data-locale="ja"]').click();
        await expect(check).toContainText('ファイル2: 2行');
    });

    test('空白を除いて同じになったIDの重複を知らせる', async ({ page }) => {
        await openMerge(page, 'ID,x\nA01,5\nA01 ,6\n', 'ID,y\nA01,9\n');
        await page.locator('#run-merge-btn').click();
        await expect(page.locator('#merge-result tbody tr')).toHaveCount(0);
        await expect(page.locator('#merge-check')).toContainText('ファイル1で同じキーが複数の行にあります: A01');
        await expect(page.locator('#merge-check')).not.toContainText('ファイル2で同じキー');
        await page.click('#merge-check summary');
        await page.click('#merge-repeat');
        await expect(page.locator('#merge-result tbody tr')).toHaveCount(2);
        await expect(page.locator('#merge-use')).toBeHidden();
        await expect(page.locator('#merge-download-btn')).toBeVisible();
    });
});

test('相関係数を文章で書いても、別の組の値だけを検出する', async ({ page }) => {
    await openApp(page);
    const result = await page.evaluate(async () => {
        const { findUnsupportedNumericalClaims } = await import('/js/ai_support.js' as any);
        const source = { analysisResultTables: [{
            sourceId: 'T1', caption: '相関行列（ピアソン）', headers: ['変数', 'x', 'y', 'z'],
            rows: [
                ['x', '1.000', '0.850** 95%CI [0.500, 0.950]', '-0.300'],
                ['y', '0.850** 95%CI [0.500, 0.950]', '1.000', '0.100'],
                ['z', '-0.300', '0.100', '1.000']
            ]
        }], analysisResults: '目安 0.4 0.7 0 1' };
        const flagged = (claim: string, pair = 'x × y') => findUnsupportedNumericalClaims({
            conclusions: [{ claim, evidence: '[T1] 相関行列 ' + pair }]
        }, source).flatMap((item: any) => item.unsupportedNumbers);
        return {
            wrong: [
                '相関係数は1', '相関係数が0でした。', '相関係数は−1です', 'The correlation is 1.',
                '相関係数は0.100です', '相関係数が-0.300でした', '相関係数（r）は０．１００', '相関係数 0.100',
                '相関係数の値は、0.100', '相関係数はr = 0.100', 'rは0.100', '相関係数は約0.100', '相関係数は−0.850',
                'The correlation coefficient is 0.100.', 'a correlation of 0.100'
            ].map(claim => [claim, flagged(claim)]),
            valid: [
                '相関係数は1ではありません', '相関係数が0なら無相関', '相関係数は0以上',
                '相関係数は0.850です', '相関係数が0.850で、強い正の相関', '相関係数は0.7以上なので強い',
                '相関係数は0.7を超えています', '相関係数は0.4から0.7なら中程度', '相関係数は0.4〜0.7なら中程度',
                '相関係数は0.100ではなく0.850', '相関係数は0ではありません', '相関係数は1つだけ示します',
                '相関係数は0.7なら強いとみなします', '相関係数は0.500であれば中程度',
                '相関係数は95%信頼区間 [0.500, 0.950] と一緒に読みます', '相関係数の信頼区間は0.500から0.950',
                'The correlation is 0.850.', 'a correlation of 0.7 or higher is strong'
            ].map(claim => [claim, flagged(claim)]),
            negative: flagged('相関係数は−0.300です', 'x × z')
        };
    });
    for (const [claim, numbers] of result.wrong) expect(numbers, claim as string).toHaveLength(1);
    for (const [claim, numbers] of result.valid) expect(numbers, claim as string).toEqual([]);
    expect(result.negative).toEqual([]);
});
