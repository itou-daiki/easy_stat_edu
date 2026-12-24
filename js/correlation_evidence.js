// The first line of an easyStat correlation cell contains the coefficient.
// A significance marker and a 95% interval can follow it.
export function normalizeNumberText(value) {
    return String(value ?? '').normalize('NFKC').replaceAll('−', '-').trim();
}

export function readCoefficient(value) {
    const token = normalizeNumberText(value).match(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/)?.[0];
    return token && Math.abs(Number(token)) <= 1 ? Number(token) : null;
}

export function readCoefficientCell(value) {
    const token = normalizeNumberText(value).match(/^(?:(?:r(?:_?s)?|ρ)\s*=\s*)?([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?=$|[\s*†])/i);
    return readCoefficient(token?.[1]);
}

export function tableReferences(evidence) {
    return normalizeNumberText(evidence).toUpperCase().match(/\bT\d+\b/g) || [];
}

// Only resolve a single explicit A × B reference. A free-text explanation,
// several pairs or a non-correlation result still use the general checks.
export function citedCoefficients(evidence, tables) {
    const refs = tableReferences(evidence);
    const sides = String(evidence).split('×');
    if (!refs.length || sides.length !== 2) return null;
    const left = sides[0].trimEnd();
    const right = sides[1].trimStart();
    const candidates = [];
    let isCorrelation = false;
    for (const table of tables) {
        if (!refs.includes(table.sourceId) || !/相関行列|correlation matrix/i.test(table.caption)) continue;
        isCorrelation = true;
        const headers = (table.headers || []).slice(1);
        const rows = table.rows || [];
        // APA headers use column numbers. Use the printed indices even when some rows are masked.
        const numbered = new Map();
        if (headers.length && headers.every(name => /^\d+$/.test(name))) {
            for (const row of rows) {
                const label = String(row[0]).match(/^(\d+)\.\s+(.+)$/);
                if (label) numbered.set(label[1], label[2]);
            }
        }
        const names = numbered.size ? headers.map(id => numbered.get(id)) : headers;
        const add = (a, b, cell) => {
            if (!a || !b || a === b) return;
            if ((left.endsWith(a) && right.startsWith(b)) || (left.endsWith(b) && right.startsWith(a))) {
                candidates.push({ length: a.length + b.length, value: readCoefficientCell(cell) });
            }
        };
        for (const row of rows) {
            const name = numbered.size ? String(row[0]).replace(/^\d+\.\s+/, '') : row[0];
            if (names.includes(name)) {
                names.forEach((column, index) => add(name, column, row[index + 1]));
            } else if (row.length === 3) {
                add(row[0], row[1], row[2]);
            }
        }
    }
    if (!isCorrelation) return null;
    // Prefer 学習時間 over 時間, for example. A missing cell cannot support a claim.
    const longest = Math.max(0, ...candidates.map(item => item.length));
    return candidates.filter(item => item.length === longest && item.value !== null).map(item => item.value);
}
