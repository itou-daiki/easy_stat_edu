export const MANUAL_SIDEBAR_EN = `
    <div class="sidebar-group">
        <div class="sidebar-group-title">Practice</div>
        <a href="#quick-start" class="sidebar-link">Compare size and price</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">Reference</div>
        <a href="#reference" class="sidebar-link">Use your own data</a>
        <a href="#ai-assist" class="sidebar-link">AI assistance</a>
    <a href="#choose-analysis" class="sidebar-link"><i class="fas fa-compass"></i> Analysis guide</a>
        <a href="#reporting" class="sidebar-link"><i class="fas fa-pen-nib"></i> Reporting results</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">1. PREPARE YOUR DATA</div>
        <a href="#prep-data" class="sidebar-link"><i class="fas fa-file-excel"></i> Spreadsheet format</a>
        <a href="#input-output" class="sidebar-link"><i class="fas fa-keyboard"></i> Input, figures, and export</a>
        <a href="#prep-types" class="sidebar-link"><i class="fas fa-shapes"></i> Numeric vs categorical</a>
        <a href="#prep-pvalue" class="sidebar-link"><i class="fas fa-lightbulb"></i> Understanding p values</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">2. UTILITIES</div>
        <a href="#util-support" class="sidebar-link"><i class="fas fa-magic"></i> Analysis guide</a>
        <a href="#util-process" class="sidebar-link"><i class="fas fa-filter"></i> Data preparation</a>
        <a href="#util-merge" class="sidebar-link"><i class="fas fa-object-group"></i> Merge data</a>
        <a href="#util-score" class="sidebar-link"><i class="fas fa-calculator"></i> Scale scores</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">3. EXPLORE</div>
        <a href="#goal-eda" class="sidebar-link"><i class="fas fa-search"></i> EDA and graphs</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">4. COMPARE GROUPS</div>
        <a href="#goal-compare-2" class="sidebar-link"><i class="fas fa-vial"></i> t and rank tests</a>
        <a href="#goal-compare-3" class="sidebar-link"><i class="fas fa-chart-bar"></i> ANOVA and Kruskal-Wallis</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">5. CATEGORICAL DATA</div>
        <a href="#goal-prop" class="sidebar-link"><i class="fas fa-table"></i> Counts and proportions</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">6. RELATIONSHIPS</div>
        <a href="#goal-relate" class="sidebar-link"><i class="fas fa-project-diagram"></i> Correlation</a>
        <a href="#goal-predict" class="sidebar-link"><i class="fas fa-chart-line"></i> Regression</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">7. SUMMARIZE</div>
        <a href="#goal-multi" class="sidebar-link"><i class="fas fa-compress-arrows-alt"></i> Factor analysis and PCA</a>
        <a href="#goal-other" class="sidebar-link"><i class="fas fa-font"></i> Time series and text</a>
    </div>
    <div class="sidebar-group">
        <div class="sidebar-group-title">8. HELP</div>
        <a href="#faq" class="sidebar-link"><i class="fas fa-question-circle"></i> Troubleshooting</a>
    </div>
`;

export const MANUAL_CONTENT_EN = `
    <section id="quick-start" class="content-section lab">
        <div class="lab-hero">
            <div>
                <p class="subject">Practice · Compare ranks</p>
                <h2>Do larger homes cost more?</h2>
                <p>Each dot represents one of 105 homes.</p>
                <div class="actions">
                    <a href="datasets/regression_train.csv" download><i class="fas fa-download" aria-hidden="true"></i>Download housing CSV</a>
                    <a href="index.html" target="_blank" rel="noopener">Open easyStat in a new tab <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
                </div>
            </div>
            <figure>
                <figcaption>Price (¥10,000)</figcaption>
                <img width="406" height="242" src="image/manual/housing.svg" alt="Scatter plot of 105 fictional homes. Larger homes tend to cost more and four homes of 82 m² have different prices.">
                <div class="legend"><span class="focus-note">◆ Four at 82 m²</span><b>Area (m²)</b></div>
            </figure>
        </div>
        <div class="lab-pair">
            <div>
                <h3><b>1</b>Load 105 homes</h3>
                <p>Click <strong>Choose file</strong> and select <strong>regression_train.csv</strong>.</p>
                <p><strong>105 rows, 7 columns</strong> → Choose an analysis</p>
                <p class="fix">150 rows? Click Choose file again and open the CSV from this guide.</p>
            </div>
            <button class="lab-shot" lang="en" type="button" data-i18n-ignore aria-haspopup="dialog">
                <span class="shot-frame"><img src="image/illustrations/st-file-en.png?v=20261226-stat" alt="Click Choose file" width="972" height="418"><i style="left:3.46%;top:42.43%;width:93.09%;height:22.01%" aria-hidden="true"></i></i></span>
                <span class="shot-caption">Enlarge screenshot</span>
            </button>
        </div>
        <div class="lab-pair">
            <div>
                <h3><b>2</b>Select Beginner mode and scroll down</h3>
                <dl>
                    <dt>Q1</dt><dd>Relationship between two numbers</dd>
                    <dt>Q2</dt><dd><strong>Monotone relationship using ranks</strong></dd>
                </dl>
                <p>Compare the order by size with the order by price.</p>
            </div>
            <button class="lab-shot" lang="en" type="button" data-i18n-ignore aria-haspopup="dialog">
                <span class="shot-frame"><img src="image/illustrations/st-rank-en.png?v=20261226-stat" alt="Select Monotone relationship using ranks in Q2" width="972" height="504"><i data-focus-start style="left:1.85%;top:63.10%;width:75.31%;height:22.22%" aria-hidden="true"></i></i></span>
                <span class="shot-caption">Enlarge screenshot</span>
            </button>
        </div>
        <div class="lab-pair">
            <div>
                <h3><b>3</b>Pick two columns in Q3</h3>
                <p>Select only the first box (area in m²) and the last box (price in units of ¥10,000). The CSV headers stay in Japanese.</p>
                <p><strong>Scroll down → Analyze → Go to results</strong></p>
            </div>
            <button class="lab-shot" lang="en" type="button" data-i18n-ignore aria-haspopup="dialog">
                <span class="shot-frame"><img src="image/illustrations/st-columns.png" alt="Area and price checked" width="992" height="222"><i style="left:1.81%;top:4.48%;width:21.84%;height:37.63%" aria-hidden="true"></i><i style="left:41.3%;top:52.87%;width:25.07%;height:37.63%" aria-hidden="true"></i></span>
                <span class="shot-caption">Enlarge screenshot</span>
            </button>
        </div>
        <div class="lab-pair">
            <div>
                <h3><b>4</b>Follow the area row to the price column</h3>
                <p>The upper right and lower left both show <strong>0.918</strong>. Values near +1 indicate similar rankings.</p>
                <p class="fix"><strong>Got 0.925?</strong> Scroll up to Back to analyses, choose ranks in Q2 and repeat step 3.</p>
            </div>
            <table class="matrix">
                  <thead><tr><th scope="col">Correlation</th><th scope="col">Area</th><th scope="col" class="trace">Price</th></tr></thead>
                  <tbody><tr><th scope="row" class="trace">Area</th><td>1.000</td><td class="match">0.918<sup>**</sup></td></tr>
                  <tr><th scope="row">Price</th><td>0.918**</td><td>1.000</td></tr></tbody>
              </table>
        </div>
        <div class="lab-pair">
            <div>
                <h3><b>5</b>Same 82 m². How far apart are the prices?</h3>
                <p>Scroll down to the lower left of the Scatterplot matrix. Some points overlap. Compare all four prices on this bar chart.</p>
            </div>
            <figure class="lab-diagram">
                <figcaption>Prices of four 82 m² homes (¥10,000)</figcaption>
                <ul class="price-list">
                    <li style="--price:2452">2,452</li>
                    <li style="--price:2896">2,896</li>
                    <li style="--price:2910">2,910</li>
                    <li style="--price:3180">3,180</li>
                </ul>
            </figure>
        </div>
        <details>
            <summary>Check your answer. Does size alone determine price?</summary>
            <p>3,180 − 2,452 = 728 units, or <strong>¥7,280,000</strong>. Larger homes tended to cost more, yet equal-sized homes had different prices.</p>
            <p>Spearman’s rank correlation was 0.918 for these 105 homes. This says nothing about predicting prices with 91.8% accuracy.</p>
        </details>
        <details>
            <summary>What does monotone mean? Why does 1.000 appear?</summary>
            <p>A monotone relationship goes in only one direction as the other value increases, allowing ties. The 1.000 entries compare each column with itself.</p>
        </details>
        <details>
                <summary>Get help reading the results</summary>
                <p>Before running the analysis, open the plain-language introduction. After running it, open the result explanation. These explanations work without sending data to an external service.</p>
                <p>AI assistance is optional. You can choose a high-school, standard, or research explanation. <a href="#ai-assist">Check what you would share</a> first.</p>
            </details>
    </section>

    <h2 id="reference">Reference</h2>
    <section id="own-data" class="content-section">
        <h2>Use your own data</h2>
        <p>Your browser runs the statistical calculations, text analysis, and chart creation. easyStat does not upload your data to an analysis server.</p>
        <div class="step-list">
            <div class="step-item"><strong>Load or enter data</strong><br>Choose an Excel or CSV file, paste a rectangular table, type directly into the grid, or use a demo dataset.</div>
            <div class="step-item"><strong>Check the data overview</strong><br>Confirm column names, inferred numeric or categorical types, row counts, and missing values.</div>
            <div class="step-item"><strong>Choose an analysis for your question</strong><br>Use the Analysis guide or the selection table below. Decide whether you are comparing groups, examining a relationship, or predicting an outcome.</div>
            <div class="step-item"><strong>Select variables and run</strong><br>Choose the outcome, predictors, grouping variables, or paired measures shown on the analysis screen.</div>
            </div>
    </section>

    <section id="ai-assist" class="content-section">
            <h2>Before using AI assistance</h2>
            <ol>
                <li><strong>Read first:</strong> open the non-AI result explanation and identify the main result yourself.</li>
                <li><strong>Preview what will be shared:</strong> choose For high school students, Standard, or Research and publication, then inspect the tables and summaries. Leave raw rows off unless they are genuinely needed and safe to share.</li>
                <li>Opening ChatGPT can put the prompt in the URL and browser history. Opting in includes up to 5 rows for ChatGPT or 10 for copy and Gemini. Check column names, tables and free text for personal information.</li>
                <li><strong>Verify the answer:</strong> match every important value and evidence label such as T1 with the easyStat result table.</li>
            </ol>
            <p><strong>Useful for:</strong> restating difficult statistics, drafting a report, and organizing possible next checks.</p>
            <p><strong>AI cannot decide by itself:</strong> whether a relationship is causal, whether the sample represents a population, or whether unreported data-collection choices were sound.</p>
            <p>On the public site, Copy text for AI prepares the prompt in your browser; copying does not send anything externally. Screen-reader graph descriptions are left out of the prompt to avoid repeating the same results. Review it before pasting it into a service approved by your school or organization. Never submit personal information, student records, confidential material, or identifiable free text.</p>
            <p>Direct Gemini access appears only for eligible users running easyStat locally. The key remains in page memory and disappears on reload or close. The Interactions API is used with API-side conversation storage disabled, but this does not change the data-use terms of the selected service plan.</p>

        <div class="alert-box info">
            <strong>AI answer order:</strong> Start with the answer, Values behind that answer, Checks before trusting the result, What this result cannot establish, How to write it in a report, and What to do next. Each next action names where to look and what observation completes the check. A nonsignificant result is not proof of equality and should not be blamed on sample size alone.
        </div>
    </section>

    <section id="input-output" class="content-section">
        <h2><i class="fas fa-keyboard"></i> Input, figure editing, and export</h2>
        <h3>When you do not have a file</h3>
        <ul>
            <li>Use <strong>Paste table</strong> to type headers and values into cells.</li>
            <li>Copy a range from Excel or another spreadsheet and paste it into the upper-left cell; rows and columns are preserved.</li>
            <li>Move with the arrow keys, Enter, and Tab. Put variable names in row 1 and one case per row below it.</li>
            <li>For text mining only, paste one document per line into <strong>Direct text input</strong>.</li>
        </ul>
        <h3>Edit figures and tables</h3>
        <ul>
            <li>With several figures, <strong>All figures</strong> is selected first. Changing the chart type or a visibility checkbox immediately updates compatible figures. A dash in a checkbox means settings differ across figures.</li>
            <li>Choose <strong>Individual</strong>, then <strong>Edit this figure</strong> above the chart to adjust it separately. Opening the editor directly also switches to Individual.</li>
            <li>In a cross-tabulation, selecting Row %, Column %, Total %, or Count updates the table, heatmap and CSV together.</li>
        </ul>
        <h3>Match axis ranges and figure sizes</h3>
        <ul>
            <li>Turn off automatic axis limits to enter a minimum or maximum. If the comparison brackets would not fit, the settings show the lowest acceptable upper limit.</li>
            <li>To compare plots on the same scale, open <strong>Edit titles, axes and size together</strong>, select <strong>Set limits</strong>, enter both limits and click <strong>Apply to all figures</strong>. You can also set titles, axis labels, width, height and aspect ratio. Blank labels and unchanged limits preserve each figure's current value.</li>
            <li>Narrow manual axis ranges can hide data or exaggerate differences. Prefer automatic limits for analysis, and disclose manual limits in exported figures.</li>
        </ul>
        <h3>Read comparison brackets and conclusions</h3>
        <ul>
            <li>The ends of each bracket point to the two groups being compared. Read the symbol directly above that bracket and check the results table for the p-value. The height of the bracket does not indicate the size of the difference.</li>
            <li>If brackets would overlap, the chart may be taller than the requested height or aspect ratio. Figure settings show the adjusted height, which is also used for the saved image. If zooming hides the brackets, select the home icon (Reset axes) to see them again.</li>
            <li>In test interpretations, yellow highlights the conclusion, including inconclusive results. It does not indicate significance. Bold teal numbers show the supporting statistics.</li>
        </ul>
        <h3>Switch between bar charts and box plots</h3>
        <ul>
            <li>Mean comparisons with raw observations can switch between a bar chart with mean and standard error and a box plot with quartiles and observed values.</li>
            <li>The line inside a box marks the median. Turn on <strong>Show data labels</strong> to see its value. Hiding a group in the legend also hides the comparison brackets and significance symbols until you show all groups again. This does not change the test results.</li>
        </ul>
        <h3>Save a figure, table or the full report</h3>
        <ul>
            <li>Before saving, check titles, labels, legends, color keys, clipping, and overlapping text.</li>
            <li>Save a chart as a PNG with the camera icon. For a word cloud or network, use the image download button. Use <strong>Copy table</strong> under Table title or below an APA table. A hidden title is not copied.</li>
            <li>To keep the full result, use the browser's print command and save as PDF. Input fields and action buttons are omitted so that result tables, interpretations, and figures remain. Check page breaks and clipped text in print preview before saving.</li>
        </ul>
    </section>

    <section id="choose-analysis" class="content-section">
        <h2><i class="fas fa-compass"></i> Analysis selection guide</h2>
        <p>Start from the question you want to answer, then confirm that your data have the required structure.</p>
        <table class="manual-table">
            <thead><tr><th>Question</th><th>Analysis</th><th>Data needed</th><th>Inspect</th></tr></thead>
            <tbody>
                <tr><td>What does the dataset look like?</td><td>Exploratory data analysis</td><td><span class="data-badge numeric">1+ numeric variables</span></td><td>Mean, median, SD, distribution, outliers, missingness</td></tr>
                <tr><td>Do two groups differ?</td><td>Independent t test or Mann-Whitney U; paired t test or Wilcoxon for paired data</td><td><span class="data-badge numeric">Numeric outcome</span><span class="data-badge category">Two groups or two measures</span></td><td>Design, estimate, confidence interval, p value, effect size</td></tr>
                <tr><td>Do three or more groups differ?</td><td>One-way or two-way ANOVA; Kruskal-Wallis</td><td><span class="data-badge numeric">Numeric outcome</span><span class="data-badge category">Group factors</span></td><td>Main effects, interaction, post-hoc comparisons</td></tr>
                <tr><td>Are categorical variables associated?</td><td>Cross-tabulation, chi-square, Fisher exact, or McNemar</td><td><span class="data-badge category">Two categorical variables</span></td><td>Counts, percentages, expected counts, residuals, p value</td></tr>
                <tr><td>Do numeric variables move together?</td><td>Correlation</td><td><span class="data-badge numeric">2+ numeric variables</span></td><td>Scatterplot, r, confidence interval, outliers</td></tr>
                <tr><td>Can a numeric outcome be predicted?</td><td>Simple or multiple regression</td><td><span class="data-badge numeric">Numeric outcome and predictors</span></td><td>Coefficients, confidence intervals, R-squared, residuals, VIF</td></tr>
                <tr><td>Can a binary outcome be predicted?</td><td>Logistic regression</td><td><span class="data-badge category">Binary outcome</span><span class="data-badge numeric">Predictors</span></td><td>Odds ratios, intervals, model fit, confusion matrix</td></tr>
                <tr><td>Can many variables be summarized?</td><td>Factor analysis or PCA</td><td><span class="data-badge numeric">3+ numeric variables</span></td><td>Adequacy, loadings, explained variance, interpretability</td></tr>
                <tr><td>What changes over order or time?</td><td>Time-series analysis</td><td><span class="data-badge numeric">Ordered numeric values</span></td><td>Trend, moving average, autocorrelation</td></tr>
                <tr><td>What patterns appear in open text?</td><td>Text mining</td><td><span class="data-badge text">One text column</span></td><td>Frequency, document frequency, TF-IDF, KWIC, co-occurrence</td></tr>
            </tbody>
        </table>
    </section>

    <section id="reporting" class="content-section">
        <h2><i class="fas fa-pen-nib"></i> Report results clearly</h2>
        <p>Report more than whether p crossed a threshold. Include the sample, direction and size of the estimate, uncertainty, statistical test, and limits of the design.</p>
        <div class="mini-checklist">
            <strong>Before writing</strong>
            <ul>
                <li>Confirm the analyzed N and how missing values were handled.</li>
                <li>Inspect raw distributions, extreme values, and the relevant assumptions.</li>
                <li>Read the estimate, confidence interval, and effect size together with p.</li>
                <li>Distinguish a difference, an association, a prediction, and a causal claim.</li>
            </ul>
        </div>
        <h3>Example structure</h3>
        <div class="result-template">In this sample, [group or variable] had [estimate and direction]. The [test name] gave [statistic, df, p], with [effect size and confidence interval]. These data [support / do not provide clear evidence for] the stated difference or association. This result does not by itself establish [equality / causality / out-of-sample prediction].</div>
    </section>

    <section id="prep-data" class="content-section">
        <h2><i class="fas fa-file-excel"></i> Spreadsheet format</h2>
        <p>Statistical software needs a simple rectangular table. Decorative spreadsheet layouts, merged cells, and extra title rows are difficult to interpret reliably.</p>
        <div class="good-bad-grid">
            <div class="bad-box"><h4>Do not use</h4><ul><li>Titles above the header row</li><li>Merged cells</li><li>Several people in one row</li><li>Units such as "kg" inside numeric cells</li><li>Different missing-value codes in the same column</li></ul></div>
            <div class="good-box"><h4>Use this structure</h4><ul><li>One variable name per column in row 1</li><li>One case or participant per row</li><li>One meaning and data type per column</li><li>Numbers only in numeric columns</li><li>Consistent category labels and missing values</li></ul></div>
        </div>
        <table class="demo-table"><thead><tr><th>ID</th><th>Group</th><th>Score</th><th>Comment</th></tr></thead><tbody><tr><td>1</td><td>A</td><td>82</td><td>Clear lesson</td></tr><tr><td>2</td><td>B</td><td>74</td><td>More practice needed</td></tr></tbody></table>
    </section>

    <section id="prep-types" class="content-section">
        <h2><i class="fas fa-shapes"></i> Numeric and categorical variables</h2>
        <div class="good-bad-grid">
            <div class="good-box"><h4>Numeric</h4><p>Arithmetic, distances, and averages are meaningful.</p><ul><li>Height, time, score, temperature</li><li>A rating scale when treated as an approximately numeric measure and justified</li></ul></div>
            <div class="bad-box"><h4>Categorical</h4><p>Values identify groups or labels; their numeric codes are not quantities.</p><ul><li>Class, sex, treatment condition</li><li>Codes such as 1 = yes and 2 = no</li></ul></div>
        </div>
        <p>If a variable appears in the wrong selector, inspect that entire column for units, stray text, inconsistent blanks, or numeric category codes.</p>
    </section>

    <section id="prep-pvalue" class="content-section">
        <h2><i class="fas fa-lightbulb"></i> What a p value means</h2>
        <p>A p value is the probability of obtaining a result at least as extreme as the observed one, assuming the null hypothesis and the model assumptions are true. It is not the probability that the result happened by chance, and it is not the probability that the null hypothesis is true.</p>
        <div class="alert-box"><strong>At a 5% threshold:</strong> p &lt; .05 is evidence against the specified null hypothesis under the analysis assumptions. It does not tell you whether an effect is large, useful, or causal. p &ge; .05 does not prove that groups are equal or that no association exists.</div>
        <p>Always read p alongside the estimate, confidence interval, effect size, sample size, graph, assumptions, and study design.</p>
    </section>

    <section id="util-support" class="content-section">
        <h2><i class="fas fa-magic"></i> Analysis guide</h2>
        <p>The guide uses your research goal and inferred variable types to suggest candidate analyses. It does not send your data to an external AI service. Treat its suggestions as a checklist: confirm the design, required variables, assumptions, and reason for the recommendation.</p>
    </section>

    <section id="util-process" class="content-section">
        <h2><i class="fas fa-filter"></i> Prepare and transform data</h2>
        <p>Filter rows, reverse-score items, group numeric values, standardize variables, recode values, calculate new columns, clean text, and handle missing or outlying cells. Record every transformation and compare row counts and distributions before and after processing.</p>
        <table class="manual-table"><thead><tr><th>Task</th><th>Check afterward</th></tr></thead><tbody><tr><td>Filter rows</td><td>Condition, retained N, and excluded cases</td></tr><tr><td>Reverse score</td><td>Scale endpoints and item direction</td></tr><tr><td>Recode or group</td><td>Meaning of every new category and missing code</td></tr><tr><td>Handle outliers</td><td>Rule, affected cells, and sensitivity of conclusions</td></tr><tr><td>Remove missing rows</td><td>Final N and whether missingness may be systematic</td></tr></tbody></table>
    </section>

    <section id="util-merge" class="content-section">
        <h2><i class="fas fa-object-group"></i> Merge data</h2>
        <p>Join two Excel or CSV files using a shared key such as student ID. Check unmatched, duplicate, and missing keys, then confirm the row count. If output names collide, change a suffix and try again.</p>
    </section>

    <section id="util-score" class="content-section">
        <h2><i class="fas fa-calculator"></i> Calculate scale scores</h2>
        <p>The app averages the available item scores for each person. Use the example scale file as a template. Enter 1 in the third column to reverse an item, or 0 or a blank for a regular item. Leave the original responses unchanged. On a five-point scale, a reversed answer of 1 becomes 5. With a regular answer of 4, the mean is 4.5. If all responses are blank, the score is blank.</p>
    </section>

    <section id="goal-eda" class="content-section">
        <h2><i class="fas fa-search"></i> Exploratory data analysis and graphs</h2>
        <p>Use EDA before formal testing to inspect data quality and shape. Compare means with medians, check variability and missingness, look for impossible values and outliers, and inspect distributions rather than assuming normality from a single summary statistic.</p>
    </section>

    <section id="goal-compare-2" class="content-section">
        <h2><i class="fas fa-vial"></i> Compare two groups or measurements</h2>
        <ul>
            <li><strong>Independent t test:</strong> compare means from two separate groups. easyStat reports Welch's test by default.</li>
            <li><strong>Paired t test:</strong> compare two measurements from the same cases; inspect the distribution of within-case differences.</li>
            <li><strong>Mann-Whitney U:</strong> compare rank distributions for two independent groups. It is not automatically a test of medians when distribution shapes differ.</li>
            <li><strong>Wilcoxon signed-rank:</strong> compare paired differences using signed ranks; its symmetry assumption and zero differences still matter.</li>
        </ul>
        <p>The t-test confidence interval shown by easyStat is for the mean difference, not for Cohen's d or d<sub>z</sub>. Check whether it crosses zero and how wide it is.</p>
        <p>When several outcomes or pairs are tested in one run, easyStat reports both raw and Holm-adjusted p values. Decisions, interpretations, and graph symbols use the adjusted values; report which tests formed the family.</p>
    </section>

    <section id="goal-compare-3" class="content-section">
        <h2><i class="fas fa-chart-bar"></i> Compare three or more groups</h2>
        <ul><li><strong>One-way ANOVA:</strong> compare means across levels of one factor.</li><li><strong>Two-way ANOVA:</strong> estimate two main effects and their interaction. Interpret a clear interaction before averaging it away in main effects.</li><li><strong>Kruskal-Wallis:</strong> compare rank distributions across independent groups.</li></ul>
        <p>An omnibus p value tells you whether the data show some overall difference; use the corrected post-hoc table to identify supported pairwise differences. Do not interpret individual pairs as confirmed when the workflow labels them exploratory.</p>
    </section>

    <section id="goal-prop" class="content-section">
        <h2><i class="fas fa-table"></i> Counts, proportions, and categorical association</h2>
        <ul><li><strong>Cross-tabulation:</strong> inspect counts and row, column, or total percentages.</li><li><strong>Chi-square:</strong> compare observed with expected counts; check expected-count conditions and adjusted residuals.</li><li><strong>Fisher exact:</strong> use an exact or Monte Carlo calculation when expected counts are small.</li><li><strong>McNemar:</strong> test paired binary change using discordant pairs.</li></ul>
        <p>For a nonsignificant overall chi-square test, unadjusted cell p values below .05 are not standalone evidence of a confirmed cell imbalance.</p>
    </section>

    <section id="goal-relate" class="content-section">
        <h2><i class="fas fa-project-diagram"></i> Correlation</h2>
        <p>Use Pearson for a linear pattern or <a href="#quick-start">Spearman to compare ranks</a>. A U-shaped pattern can have a correlation close to zero. A correlation coefficient ranges from -1 to 1 and describes the direction and strength of a bivariate association. Inspect the scatterplot for nonlinearity, clusters, and influential values. Correlation does not establish causation and can be distorted by range restriction or confounding.</p>
    </section>

    <section id="goal-predict" class="content-section">
        <h2><i class="fas fa-chart-line"></i> Regression and prediction</h2>
        <ul><li><strong>Simple regression:</strong> model one numeric outcome from one predictor.</li><li><strong>Multiple regression:</strong> estimate each predictor's adjusted association while holding the others constant; inspect residuals and VIF.</li><li><strong>Logistic regression:</strong> model a binary outcome; odds ratios are not direct multipliers of probability.</li></ul>
        <div class="alert-box">Training-data accuracy can be optimistic. Use cross-validation or new data to evaluate prediction. Observational regression coefficients do not establish cause and effect.</div>
    </section>

    <section id="goal-multi" class="content-section">
        <h2><i class="fas fa-compress-arrows-alt"></i> Factor analysis and PCA</h2>
        <p><strong>Factor analysis</strong> explores latent constructs that may account for correlations among items. Check KMO, Bartlett's test, communalities, factor count, rotation, loadings, cross-loadings, and substantive interpretability.</p>
        <p><strong>PCA</strong> forms components that summarize variance in observed numeric variables. Check eigenvalues, explained variance, loadings, and score plots. Component loadings are not factor loadings, and signs can reverse without changing the solution.</p>
    </section>

    <section id="goal-other" class="content-section">
        <h2><i class="fas fa-font"></i> Time series and text mining</h2>
        <p><strong>Time series:</strong> ensure observations are correctly ordered, then inspect the raw series, moving average, and autocorrelation. A visible trend or recurring pattern is descriptive and does not by itself identify a cause.</p>
        <p><strong>Text mining:</strong> select a text column or enter one document per line. Review term frequency, document frequency, TF-IDF, estimated part-of-speech rankings, KWIC, word clouds, and co-occurrence.</p>
        <h3>Prepare and group terms</h3>
        <ul>
            <li>Fast segmentation estimates parts of speech. Choose MeCab to group Japanese inflections by dictionary form. It loads about 14 MB on first use and runs locally. Select parts of speech and custom terms in the extraction settings.</li>
            <li>After analysis, open <strong>Review synonyms and spellings</strong>. Compare examples and choose a label. Use <strong>Merge and recount</strong> only when both terms mean the same thing for your question. Otherwise, keep them separate. Choose two terms manually for pairs not suggested. If a phrase was split, use <strong>Extract as one term</strong> before comparing it.</li>
            <li>Grouping preserves the original text. Two spellings used once in the same response count as two occurrences in one document. Groups apply across categories. Use <strong>Undo merge</strong> to restore the separate counts. Changing the input, selected columns, tokenizer or extraction settings, or leaving the analysis resets your choices. Record the groupings and reasons in your report.</li>
        </ul>
        <h3>Check suggestions from ChatGPT</h3>
        <ul>
            <li>Under <strong>Review synonyms and spellings</strong>, choose <strong>Get suggestions from ChatGPT</strong>. Only terms are included, not sentences or categories. Filtering can miss private names. Remove any sensitive terms, one line at a time, before confirming. <strong>Ask ChatGPT</strong> includes the terms in a link. Choose <strong>Copy prompt</strong> instead to keep them out of the URL. Neither option needs an API key in easyStat.</li>
            <li>Paste the reply (for example <code>[["smartphone","smart phone"]]</code>) and select <strong>Review suggestions</strong>. Compare the original examples and choose which groups and display terms to use. Only <strong>Merge selected groups and recount</strong> changes the counts. <code>[]</code> means no suggestions. Unknown terms, overlapping groups and terms marked to stay separate are skipped.</li>
        </ul>
        <h3>Read word clouds and networks</h3>
        <ul>
            <li>Word clouds use term frequency, TF-IDF, or a group’s adjusted residual. Color indicates part of speech.</li>
            <li>If 4 of the 10 sentences containing either term contain both, Jaccard similarity is 0.4. Repetition within a unit counts once. Document units allow matches across sentences in the same response.</li>
            <li>Circle size represents frequency. Solid lines join terms in a community, dashed lines link communities. Read edges and original contexts, not distances. Top edges include ties. A coefficient threshold replaces the edge count limit.</li>
        </ul>
        <h3>Compare categories</h3>
        <ul>
            <li>In category analysis, squares are groups. Circle color shows the number of linked groups. Adjusting group means changes edge selection and width. Open Edge counts and calculations for raw and adjusted values.</li>
            <li>Compare document rates when group sizes differ. Distinctive terms with higher rates than in other groups are ranked by Jaccard. Check original contexts in KWIC. Extraction and layout can differ from KH Coder.</li>
        </ul>
    </section>

    <section id="faq" class="content-section">
        <h2><i class="fas fa-question-circle"></i> Troubleshooting</h2>
        <div class="faq-item"><div class="faq-q"><i class="fas fa-q"></i> My file does not load.</div><div class="faq-a">Remove title rows and merged cells. Put one variable name in each first-row cell and one case per row below it. Check the file extension and empty columns.</div></div>
        <div class="faq-item"><div class="faq-q"><i class="fas fa-q"></i> The Run button is disabled.</div><div class="faq-a">Select every required variable. If a column is missing from a selector, check whether it was inferred as the wrong type.</div></div>
        <div class="faq-item"><div class="faq-q"><i class="fas fa-q"></i> A numeric column is not listed.</div><div class="faq-a">Look for units, spaces, words such as "about," or inconsistent missing-value markers. Numeric columns should contain numbers only.</div></div>
        <div class="faq-item"><div class="faq-q"><i class="fas fa-q"></i> Should I always use a nonparametric test?</div><div class="faq-a">No. Nonparametric methods make different assumptions and answer rank-based questions; they are not universally safer or more powerful. Match the method to the study design, estimand, and data shape.</div></div>
        <div class="faq-item"><div class="faq-q"><i class="fas fa-q"></i> Can I conclude there is no difference when p is above .05?</div><div class="faq-a">No. State that the sample did not provide sufficiently clear evidence at the chosen threshold, then report the estimate, interval, effect size, and precision.</div></div>
    </section>
`;
