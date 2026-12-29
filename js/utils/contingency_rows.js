// Keep worksheet coordinates out of user columns, exports and AI previews.
const sourceNumbers = new WeakMap();

export function rememberSourceRow(record, number) {
    sourceNumbers.set(record, number);
}

export function sourceNumber(row, index) {
    return sourceNumbers.get(row) ?? index + 2;
}

export function responseLabel(value) {
    if (typeof value !== 'string') return '';
    const label = value.trim();
    return label === '無回答' || label === '未回答' ? label : '';
}

// Blank cells are always missing. A literal nonresponse label is optional,
// since a survey about response status may use it as a real category.
export function selectCases(data, rowVar, colVar, includeNonresponse = false) {
    const validRows = [];
    const excluded = [];
    let hasLabels = false;
    for (const [index, row] of data.entries()) {
        const missing = [];
        for (const name of [rowVar, colVar]) {
            const value = row[name];
            const label = responseLabel(value);
            if (label) hasLabels = true;
            if (value == null || String(value).trim() === '' || (label && !includeNonresponse)) {
                missing.push({ name, label });
            }
        }
        if (missing.length) {
            excluded.push({ number: sourceNumber(row, index), missing, row });
        } else {
            validRows.push(row);
        }
    }
    return { validRows, excluded, hasLabels, includeNonresponse, rowVar, colVar };
}
