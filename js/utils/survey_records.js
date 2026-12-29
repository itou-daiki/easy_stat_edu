import { responseLabel, sourceNumber } from './contingency_rows.js';
import { isIntegerCode } from './data_input.js';

// Keep the worksheet references with this dataset only. They are not columns:
// they must not enter a subsequent analysis, file export or AI request.
const joins = new WeakMap();
const markers = new WeakMap();
export const identityColumn = name => /^(?:id|回答者id|生徒id|生徒番号|学籍番号|参加者id|個人id)$/i.test(name.trim());

export function rememberJoin(rows, key, origins, omitted) {
    joins.set(rows, { key, origins, omitted });
}

// Offer a reversible conversion only when every other nonblank cell is numeric.
export function responseColumns(rows) {
    const choices = new Map();
    for (const name of Object.keys(rows[0] || {})) {
        if (identityColumn(name) || joins.get(rows)?.key === name) continue;
        let numeric = 0;
        const labels = [];
        for (const row of rows) {
            const value = row[name];
            if (value == null || value === '') continue;
            if (responseLabel(value)) labels.push([row, value]);
            else if (isIntegerCode(value) || !Number.isFinite(Number(value))) {
                numeric = 0;
                break;
            } else numeric++;
        }
        if (numeric && labels.length) choices.set(name, labels);
    }
    return choices;
}

export function setResponsePolicy(choices, enabled) {
    for (const [name, labels] of choices) {
        for (const [row, value] of labels) {
            if (!markers.has(row)) markers.set(row, new Map());
            if (enabled) markers.get(row).set(name, value.trim());
            else markers.get(row).delete(name);
            row[name] = enabled ? null : value;
        }
    }
}

export function repeatedIdentifier(rows) {
    const key = joins.get(rows)?.key || Object.keys(rows[0] || {}).find(identityColumn);
    if (!key) return null;
    const seen = new Map();
    for (const [i, row] of rows.entries()) {
        const id = String(row[key] ?? '').trim();
        if (!id) continue;
        if (seen.has(id)) return { key, first: seen.get(id), next: sourceNumber(row, i) };
        seen.set(id, sourceNumber(row, i));
    }
    return null;
}

export function pairedRecords(rows, before, after) {
    const join = joins.get(rows);
    const records = rows.map((row, index) => {
        const origin = join?.origins[index] || { line: sourceNumber(row, index) };
        const a = row[before], b = row[after];
        const missing = [before, after].filter(name => !Number.isFinite(row[name]))
            .map(name => ({ name, marker: markers.get(row)?.get(name) }));
        return { ...origin, a, b, missing, used: !missing.length };
    });
    const used = records.filter(row => row.used);
    return { before, after, key: join?.key, used, records: records.concat(join?.omitted || []) };
}
