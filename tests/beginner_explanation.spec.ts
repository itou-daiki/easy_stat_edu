import { expect, test } from '@playwright/test';
import path from 'path';

test.describe('初学者向けの共通説明', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#main-app')).toBeVisible();
    });

    test('各分析で「簡単に説明すると」を必要なときだけ開ける', async ({ page }) => {
        await page.locator('.feature-card[data-analysis="text_mining"]').click();

        const explanation = page.locator('[data-beginner-explanation="text_mining"]');
        await expect(explanation).toHaveCount(1);
        await expect(explanation.locator('summary')).toContainText('簡単に説明すると');
        await expect(explanation.locator('summary')).toContainText('高校生向け');
        await expect(explanation).not.toHaveAttribute('open', '');

        await explanation.locator('summary').press('Enter');
        await expect(explanation).toHaveAttribute('open', '');
        await expect(explanation).toContainText('まず見るところ');
        await expect(explanation).toContainText('読み違えに注意');
        await expect(explanation).toContainText('探究の4ステップ');
        await expect(explanation.locator('.inquiry-flow [aria-current="step"]')).toContainText('分析');
        await expect(explanation).toContainText('結果が出たら');
        await expect(explanation.locator('.beginner-next-actions li')).toHaveCount(3);
        await expect(explanation).toContainText('KWIC');
        await expect(explanation).toContainText('共起は因果関係を表しません');

        await page.getByRole('button', { name: '機能選択に戻る' }).click();
        await page.locator('.feature-card[data-analysis="data_merge"]').click();
        await expect(page.locator('[data-beginner-explanation="data_merge"]')).toHaveCount(1);
        await expect(page.locator('[data-beginner-explanation]')).toHaveCount(1);
    });

    test('AI支援には高校生向けと研究・論文向けの表記がある', async ({ page }) => {
        const levelSelect = page.locator('#ai-explanation-level');
        await expect(levelSelect.locator('option[value="simple"]')).toHaveText('高校生向け（やさしく）');
        await expect(levelSelect.locator('option[value="detailed"]')).toHaveText('研究・論文向け（詳しく）');
        await expect(page.locator('[data-ai-question*="高校生にもわかる言葉"]')).toContainText('高校生向け');

        await page.locator('.feature-card[data-analysis="text_mining"]').click();
        await page.locator('#ai-assist-toggle').click();
        const guide = page.locator('.ai-beginner-guide');
        await expect(guide.locator('summary')).toContainText('生成AI支援を初めて使う方へ');
        await guide.locator('summary').press('Enter');
        await expect(guide).toHaveAttribute('open', '');
        await expect(guide).toContainText('AIに頼めること');
        await expect(guide).toContainText('AIだけでは決められないこと');
        await expect(guide.locator('li')).toHaveCount(3);
    });

    test('マニュアルにも初学者向け導線とAI説明レベルが記載されている', async ({ page }) => {
        await page.goto('/manual.html');
        const quickStart = page.locator('#quick-start');
        await expect(quickStart).toContainText('2つの「簡単に説明すると」を必要なときだけ開く');
        await expect(quickStart).toContainText('今回の結果を簡単に説明すると');
        await expect(quickStart).toContainText('この説明を開くだけで外部通信は行いません');
        await expect(quickStart).toContainText('高校生向け（やさしく）');
        await expect(quickStart).toContainText('研究・論文向け（詳しく）');
    });

    test('トップ画面の全23機能に専用説明が定義されている', async ({ page }) => {
        const analysisTypes = await page.locator('.feature-card').evaluateAll(cards => {
            return cards.map(card => (card as HTMLElement).dataset.analysis).filter(Boolean) as string[];
        });
        const source = await page.evaluate(async () => (await fetch('/js/main.js')).text());
        const beginnerBlock = source
            .split('const BEGINNER_EXPLANATIONS = {')[1]
            .split('\n};\n\nconst RESULT_METRIC_DEFINITIONS')[0];
        const definedTypes = Array.from(beginnerBlock.matchAll(/^    ([a-z0-9_]+): \{/gm), match => match[1]);

        expect(analysisTypes).toHaveLength(23);
        expect(definedTypes.sort()).toEqual(analysisTypes.sort());
    });

    test('全指標に「意味」と「見方」の説明がそろっている', async ({ page }) => {
        const source = await page.evaluate(async () => (await fetch('/js/main.js')).text());
        const metricBlock = source
            .split('const RESULT_METRIC_DEFINITIONS = {')[1]
            .split('\n};\n\nconst RESULT_METRICS_BY_ANALYSIS')[0];
        const definitions = Array.from(
            metricBlock.matchAll(/^    ([a-z0-9_]+): \{([\s\S]*?)^    \},?$/gm),
            match => ({ key: match[1], body: match[2] })
        );

        expect(definitions).toHaveLength(48);
        for (const definition of definitions) {
            expect(definition.body, `${definition.key}の意味`).toMatch(/\n        meaning: '.+'/);
            expect(definition.body, `${definition.key}の見方`).toMatch(/\n        reading: '.+'/);
        }
    });

    test('データ読込後に全23機能で説明を1つだけ描画できる', async ({ page }) => {
        test.setTimeout(120_000);
        await page.locator('#main-data-file').setInputFiles(
            path.join(__dirname, '../datasets/demo_all_analysis.csv')
        );
        await expect(page.locator('#main-file-info')).toBeVisible();

        const analysisTypes = await page.locator('.feature-card').evaluateAll(cards => {
            return cards.map(card => (card as HTMLElement).dataset.analysis).filter(Boolean) as string[];
        });

        for (const analysisType of analysisTypes) {
            const card = page.locator(`.feature-card[data-analysis="${analysisType}"]`);
            await expect(card, `${analysisType}が利用可能`).not.toHaveClass(/disabled/);
            await card.click();

            const explanation = page.locator(`[data-beginner-explanation="${analysisType}"]`);
            await expect(explanation, `${analysisType}の説明`).toHaveCount(1);
            await expect(explanation.locator('summary')).toContainText('簡単に説明すると');
            const placement = await explanation.evaluate(element => ({
                parentTag: element.parentElement?.tagName,
                width: element.getBoundingClientRect().width,
                summaryHeight: element.querySelector('summary')?.getBoundingClientRect().height || 0
            }));
            expect(placement.parentTag).not.toBe('STYLE');
            expect(placement.parentTag).not.toBe('SCRIPT');
            expect(placement.width).toBeGreaterThan(200);
            expect(placement.summaryHeight).toBeGreaterThanOrEqual(60);
            const heading = page.locator('#analysis-content .analysis-top-header');
            await expect(heading.locator('.analysis-title h3')).toBeVisible();
            await expect(heading.locator('.example-zoom svg[role="img"]')).toHaveCount(1);
            await expect(heading.locator('.example-zoom')).toHaveAccessibleName(/例.*説明図を拡大/);
            await expect(heading.locator('.analysis-example')).toBeHidden();

            await page.getByRole('button', { name: '機能選択に戻る' }).click();
        }
    });

    test('狭い画面でも説明文が横にはみ出さない', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator('.feature-card[data-analysis="text_mining"]').click();

        const explanation = page.locator('[data-beginner-explanation="text_mining"]');
        await explanation.locator('summary').click();
        const overflow = await explanation.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return {
                pageWidth: document.documentElement.clientWidth,
                left: rect.left,
                right: rect.right,
                scrollWidth: element.scrollWidth,
                clientWidth: element.clientWidth
            };
        });

        expect(overflow.left).toBeGreaterThanOrEqual(0);
        expect(overflow.right).toBeLessThanOrEqual(overflow.pageWidth + 1);
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
        const gridColumns = await explanation.locator('.beginner-explanation-grid').evaluate(element => {
            return getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length;
        });
        expect(gridColumns).toBe(1);
    });
});
