// Plotly keeps the anchor in data units but renders the legs, gaps and type in
// pixels. Changing the axis scale therefore cannot squeeze two rows together.
const LEG = 5;
const SYMBOL_GAP = 2;
const FONT_SIZE = 14;
const ROW_STEP = 28;
const TOP_CLEARANCE = 12;
const MIN_DATA_HEIGHT = 75;

export function comparisonBrackets(pairs, minimum, maximum, { baselineZero = true, range } = {}) {
    const low = baselineZero ? Math.min(minimum, 0) : minimum;
    const high = baselineZero ? Math.max(maximum, 0) : maximum;
    const span = high - low || Math.abs(range) || Math.max(Math.abs(high), 1) * 0.1;
    const recommendedMinY = baselineZero && low >= 0 && high > 0
        ? 0 : low - span * (baselineZero ? 0.06 : 0.08);
    const shapes = [];
    const annotations = [];
    const rows = [];

    // Place shorter comparisons first. Non-overlapping pairs can share a row,
    // but pairs with a common endpoint must have separate legs.
    const intervals = pairs
        .filter(({ x1, x2, text }) => Number.isFinite(x1) && Number.isFinite(x2)
            && x1 !== x2 && text && text !== 'n.s.')
        .map(({ x1, x2, text }) => ({ left: Math.min(x1, x2), right: Math.max(x1, x2), text }))
        .sort((a, b) => {
            const difference = (a.right - a.left) - (b.right - b.left);
            return Math.abs(difference) < 1e-8 ? a.left - b.left : difference;
        });
    for (const { left, right, text } of intervals) {
        let row = rows.findIndex(spans => spans.every(s => right < s.left || left > s.right));
        if (row < 0) row = rows.push([]) - 1;
        rows[row].push({ left, right });

        // Box plots also need to clear the marker and the median label above it.
        const bridge = (baselineZero ? 14 : 30) + row * ROW_STEP;
        const line = {
            type: 'line', xref: 'x', yref: 'y', ysizemode: 'pixel', yanchor: high,
            line: { color: 'black', width: 1.5 }, _comparisonBracket: true
        };
        shapes.push(
            { ...line, x0: left, x1: right, y0: bridge, y1: bridge },
            { ...line, x0: left, x1: left, y0: bridge - LEG, y1: bridge },
            { ...line, x0: right, x1: right, y0: bridge - LEG, y1: bridge }
        );
        annotations.push({
            x: (left + right) / 2, y: high, xref: 'x', yref: 'y',
            xanchor: 'center', yanchor: 'bottom', yshift: bridge + SYMBOL_GAP,
            text, font: { size: FONT_SIZE, color: 'black' }, borderpad: 0, bgcolor: 'white',
            showarrow: false, _annotationType: 'bracket'
        });
    }

    const space = comparisonSpace(annotations);
    const recommendedMaxY = space
        ? space.maximumFor(recommendedMinY, Math.max(280, space.minimumHeight))
        : high + span * 0.12;
    return { shapes, annotations, recommendedMinY, recommendedMaxY };
}

export function comparisonSpace(annotations) {
    const labels = annotations.filter(a => a?._annotationType === 'bracket' && Number.isFinite(a.yshift));
    if (!labels.length) return null;
    const anchor = labels[0].y;
    const padding = Math.max(...labels.map(a => a.yshift + a.font.size + 3)) + TOP_CLEARANCE;
    // Keep a useful data area even when a long stack would otherwise fill the frame.
    const dataHeight = Math.max(MIN_DATA_HEIGHT, Math.min(220, Math.round(padding * 0.9)));
    return {
        anchor,
        minimumHeight: padding + dataHeight,
        maximumFor(minimum, height) {
            // (max - anchor) / (max - min) = padding / height.
            const span = anchor - minimum;
            const maximum = anchor + span * padding / Math.max(1, height - padding);
            // Round up so the suggested maximum is also valid in the editor.
            const step = 10 ** (Math.floor(Math.log10(span)) - 4);
            return Number((Math.ceil(maximum / step) * step).toPrecision(12));
        }
    };
}
