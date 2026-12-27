// 0 と 0.5 は数値。先頭に追加の 0 がある整数は、桁数に意味のあるコードとして残す。
export function isPaddedCode(value) {
    return typeof value === 'string' && /^0\d+$/.test(value.trim());
}

/** CSV identifiers beyond Number.MAX_SAFE_INTEGER must retain every digit. */
export function isIntegerCode(value) {
    if (typeof value !== 'string') return false;
    const text = value.trim();
    return isPaddedCode(text) || (/^[+-]?\d+$/.test(text) && !Number.isSafeInteger(Number(text)));
}

export function readFirstWorksheet(source, options) {
    const workbook = XLSX.read(source, options);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (options.type === 'array') {
        // Excelの表示書式「00」などで補った0だけを残す。丸められた測定値は元の数値を使う。
        for (const address in sheet) {
            const cell = sheet[address];
            if (cell?.t === 'n' && isPaddedCode(cell.w) && Number(cell.w) === cell.v) {
                sheet[address] = { t: 's', v: cell.w };
            }
        }
    }
    return sheet;
}

// データ結合と因子得点の独立したアップロード画面でも、メイン画面と同じ規則で読む。
export async function readUploadedFile(file) {
    if (!/\.(csv|xlsx?)$/i.test(file.name)) {
        throw new Error('CSV / Excel (.csv, .xlsx, .xls)');
    }
    const csv = /\.csv$/i.test(file.name);
    const source = csv ? decodeCsv(await file.arrayBuffer()) : await file.arrayBuffer();
    const sheet = readFirstWorksheet(source, csv ? { type: 'string', raw: true } : { type: 'array' });
    // Both tools read the schema from the first row. Retain every header there.
    return XLSX.utils.sheet_to_json(sheet, { defval: null });
}

// Upload slots are independent. Ignore replies from an old selection or closed view.
const activeUploads = new WeakMap();
export async function readLatestUpload(input, file) {
    input.value = '';
    const request = Symbol();
    activeUploads.set(input, request);
    const current = () => input.isConnected && activeUploads.get(input) === request;
    try {
        const data = await readUploadedFile(file);
        return current() ? data : null;
    } catch (error) {
        if (current()) throw error;
        return null;
    }
}

/** Decode Japanese spreadsheets exported as CSV without replacement characters. */
export function decodeCsv(bytes) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        try {
            return new TextDecoder('shift_jis', { fatal: true }).decode(bytes);
        } catch {
            throw new Error('CSVの文字コードを判定できません。UTF-8で保存して読み直してください。');
        }
    }
}

/** Quote headings and cell values with the same CSV rules. */
export function resultsCsv(rows) {
    if (!rows.length) return '';
    const headers = Object.keys(rows[0]);
    const field = value => {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    };
    return [headers.map(field).join(','), ...rows.map(row =>
        headers.map(key => field(row[key])).join(',')
    )].join('\n');
}
