import { test, expect } from '@playwright/test';

test('ChatGPT vocabulary handoff only applies checked groups, recounts every category and can be undone', async ({page, context}) => {
    await context.grantPermissions(['clipboard-read','clipboard-write']);
    await page.goto('/');
    await page.evaluate(() => {
        (window as any).opened = [];
        window.open = url => { (window as any).opened.push(String(url)); return null; };
    });
    await page.setInputFiles('#main-data-file', {
        name:'sample.csv', mimeType:'text/csv',
        buffer:Buffer.from('学年,感想\n非公開A,友達 友だち 仲間 学習\n非公開A,友達 勉強\n非公開B,仲間 学習\n非公開B,運動 勉強')
    });
    await page.waitForSelector('#main-file-info');
    await page.click('[data-analysis=text_mining]');
    await page.selectOption('#text-var','感想');
    await page.selectOption('#category-var','学年');
    await page.click('#run-text-btn');
    const review = page.locator('#tm-review');
    await review.locator('summary').first().click();
    await review.locator('[data-review-mode=chatgpt]').click();
    const terms = review.locator('[data-export-terms]');
    expect(await terms.inputValue()).toContain('友達');
    await terms.fill('友達\n友だち\n仲間\n学習\n勉強');
    await expect(review.locator('[data-open-chatgpt]')).toBeDisabled();
    await review.locator('[data-reviewed]').check();
    await review.locator('[data-copy-prompt]').click();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain('["友達","友だち","仲間","学習","勉強"]');
    expect(prompt).not.toMatch(/非公開|友達 友だち 仲間|学年|運動/);
    expect(await page.evaluate(() => (window as any).opened)).toHaveLength(0);
    await review.locator('[data-open-chatgpt]').click();
    const url = new URL(await page.evaluate(() => (window as any).opened[0]));
    expect(url.origin).toBe('https://chatgpt.com');
    expect(url.searchParams.get('q')).toBe(prompt);
    const reply = review.locator('[data-term-reply]');
    await reply.fill('[["友達","友だち","仲間"],["学習","勉強"],["運動","架空"]]');
    await review.locator('[data-preview-groups]').click();
    const choices = review.locator('[data-choose-group]');
    await expect(choices).toHaveCount(2);
    await expect(review).toContainText('5回・3文書');
    await expect(review.locator('[data-apply-groups]')).toBeDisabled();
    await review.locator('[data-examples]').first().click();
    await expect(review.locator('[data-exchange] mark').first()).toBeVisible();
    await choices.first().check();
    await review.locator('[data-representative]').first().selectOption('仲間');
    const row = page.locator('#overall-term-table-body tr').filter({hasText:'仲間'});
    await expect(row.locator('td').nth(2)).toHaveText('2');
    await review.locator('[data-apply-groups]').click();
    await expect(row.locator('td').nth(2)).toHaveText('5');
    await expect(page.locator('#overall-term-table-body [data-term=勉強]')).toHaveCount(1);
    await page.click('#tm-cat-tab-btn');
    const group = page.locator('.tm-comparison-table tr').filter({hasText:'仲間'});
    await expect(group.locator('td').nth(0)).toContainText('2/2');
    await expect(group.locator('td').nth(1)).toContainText('1/2');
    await review.locator('[data-undo]').click();
    await expect(row.locator('td').nth(2)).toHaveText('2');
});

test('bad replies never alter the data, edited terms revoke sharing and overlapping choices cannot slip through', async ({page}) => {
    await page.goto('/');
    await page.click('[data-analysis=text_mining]');
    await page.fill('#tm-direct-text','部活 部活動 勉強 学習 授業\n部活動 部活 学習 勉強');
    await page.click('#run-text-btn');
    const panel = page.locator('#tm-review');
    await panel.locator('summary').click();
    await panel.locator('[data-skip]').click();
    await panel.locator('[data-review-mode=chatgpt]').click();
    const terms = panel.locator('[data-export-terms]');
    const reply = panel.locator('[data-term-reply]');
    const verify = panel.locator('[data-preview-groups]');
    await panel.locator('[data-reviewed]').check();
    await terms.fill((await terms.inputValue()).replace('授業',''));
    await expect(panel.locator('[data-reviewed]')).not.toBeChecked();
    await expect(panel.locator('[data-open-chatgpt]')).toBeDisabled();
    await reply.fill('<img src=x onerror="alert(1)">');
    await verify.click();
    await expect(panel.locator('[data-import-status]')).toContainText('貼り付け');
    await expect(panel.locator('[data-exchange] img')).toHaveCount(0);
    await reply.fill('[["部活動","部活"],["勉強","学習"]]');
    await verify.click();
    await expect(panel.locator('[data-import-status]')).toContainText('別の語');
    await expect(panel.locator('[data-choose-group]')).toHaveCount(1);
    await panel.locator('[data-choose-group]').check();
    await panel.locator('summary').click();
    await panel.locator('summary').click();
    await expect(panel.locator('[data-choose-group]')).toBeChecked();
    await reply.fill('[]');
    await expect(panel.locator('[data-apply-groups]')).toHaveCount(0);
    await page.locator('button[data-locale=en]').first().click();
    await verify.click();
    await expect(panel.locator('[data-import-status]')).toContainText('No suggestions');
    await expect(panel.locator('[data-undo]')).toHaveCount(0);
});

test('review compares occurrences, preserves KWIC and undoes without another tokenizer run', async ({page}) => {
    await page.goto('/');
    await page.click('[data-analysis=text_mining]');
    await page.fill('#tm-direct-text', 'ＰＣとパソコンで練習。\nPCで練習。\nパソコンで実習。');
    await page.selectOption('#tm-engine','mecab');
    const workers = [];
    page.on('worker', worker => workers.push(worker));
    await page.click('#run-text-btn');
    const review = page.locator('#tm-review');
    await expect(review.locator('summary')).toContainText('パソコン', {timeout: 20000});
    await review.locator('summary').click();
    await expect(review.locator('mark')).toContainText(['パソコン', 'ＰＣ']);
    await expect(review).toContainText('4回・3文書');
    const row = page.locator('#overall-term-table-body tr').filter({hasText:'パソコン'});
    await expect(row.locator('td').nth(2)).toHaveText('2');
    await review.getByRole('button', {name:'別の語として扱う'}).click();
    await expect(row.locator('td').nth(2)).toHaveText('2');
    await review.getByRole('button', {name:'候補に戻す'}).click();
    await review.getByRole('button', {name:'まとめて再集計'}).click();
    await expect(row.locator('td').nth(2)).toHaveText('4');
    await expect(row.locator('td').nth(3)).toHaveText('3');
    await expect(page.locator('#analysis-results [data-term=pc]')).toHaveCount(0);
    await row.locator('button').click();
    await expect(page.locator('#kwic-content mark')).toHaveText(['ＰＣ','パソコン','PC','パソコン']);
    await page.click('#kwic-close');
    await review.getByRole('button', {name:'統合を解除'}).click();
    await expect(row.locator('td').nth(2)).toHaveText('2');
    expect(workers).toHaveLength(1);
    await page.fill('#tm-direct-text', '部活の感想');
    await expect(review).toBeHidden();
});

test('split compounds require separate approval before synonym review', async ({page}) => {
    await page.goto('/');
    await page.click('[data-analysis=text_mining]');
    await page.fill('#tm-direct-text', '部活動で走る。\n部活と部活動。');
    await page.selectOption('#tm-engine','mecab');
    await page.click('#run-text-btn');
    const review = page.locator('#tm-review');
    await expect(review.locator('summary')).toContainText('部活動');
    await review.locator('summary').click();
    await expect(review.locator('[data-merge]')).toHaveCount(0);
    await review.getByRole('button', {name:'1語として抽出'}).click();
    await expect(page.locator('#tm-force-terms')).toHaveValue('部活動');
    await expect(review).toContainText('3回・2文書');
    await expect(review.locator('[data-merge]')).toBeEnabled();
    await expect(page.locator('#overall-term-table-body [data-term=部活動]')).toBeVisible();
});

test('manual grouping and group comparisons use the same labels, counts and originals', async ({page}) => {
    await page.goto('/');
    await page.setInputFiles('#main-data-file', {
        name: 'review.csv', mimeType: 'text/csv',
        buffer: Buffer.from('学年,感想\n1年,友だち 友達と遊ぶ。\n1年,友達と一緒に学習。\n2年,仲間と遊ぶ。\n2年,一人で学習。')
    });
    await page.waitForSelector('#main-file-info');
    await page.click('[data-analysis=text_mining]');
    await page.selectOption('#text-var','感想');
    await page.selectOption('#category-var','学年');
    await page.click('#run-text-btn');
    await page.click('#tm-review summary');
    const review = page.locator('#tm-review');
    await review.locator('[data-label]').selectOption('友だち');
    await review.locator('[data-merge]').click();
    await review.locator('[data-manual]').click();
    const selects = review.locator('.tm-review-manual select');
    await selects.nth(0).selectOption('友だち');
    await selects.nth(1).selectOption('仲間');
    await expect(review).toContainText('4回・3文書');
    await review.locator('[data-skip]').click();
    await review.locator('[data-restore]').click();
    await review.locator('[data-merge]').click();
    await page.click('#tm-cat-tab-btn');
    const row = page.locator('.tm-comparison-table tr').filter({hasText:'友だち'});
    await expect(row.locator('td').nth(0)).toContainText('2/2');
    await expect(row.locator('td').nth(1)).toContainText('1/2');
    await row.locator('button').click();
    await expect(page.locator('#kwic-content mark')).toHaveCount(4);
    await page.click('#kwic-close');
    await page.click('#run-text-btn');
    await expect(page.locator('#overall-term-table-body tr').filter({hasText:'友だち'}).locator('td').nth(2)).toHaveText('4');
    await page.selectOption('#text-var', '学年');
    await expect(review).toBeHidden();
});

test('open review examples are not copied into the AI prompt', async ({page}) => {
    await page.goto('/');
    await page.click('[data-analysis=text_mining]');
    await page.fill('#tm-direct-text', '部活の話はここだけの秘密。\n部活動で走る。\n部活で走る。');
    await page.click('#run-text-btn');
    await page.click('#tm-review summary');
    await expect(page.locator('.tm-review-examples')).toContainText('部活の話はここだけの秘密');
    await page.click('#ai-assist-toggle');
    await page.click('.ai-context-settings summary');
    await page.click('#ai-preview-context-btn');
    const preview = page.locator('#ai-context-preview-json');
    await expect(preview).toContainText('"rawDataIncluded": false');
    await expect(preview).not.toContainText('部活の話はここだけの秘密');
});
