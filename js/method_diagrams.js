// Shared by the method chooser, analysis examples and illustrated manual.
const blue = '#1066ae',
    rust = '#ae430d',
    ink = '#183654',
    teal = '#067469',
    rule = '#b7cada';
const svg = (w, h, content, desc) =>
    `<svg viewBox="0 0 ${w} ${h}" ${desc ? `role="img" aria-label="${desc}"` : 'aria-hidden="true"'}>${content}</svg>`;
const line = (x, y, u, v, c = rule, d = 1.5, dash = '') =>
    `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${c}" stroke-width="${d}" stroke-dasharray="${dash}"/>`;
const box = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const dot = (x, y, c = blue, r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const label = (x, y, value, c = ink, size = 13, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="700" font-size="${size}" fill="${c}">${value}</text>`;
const repeat = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join('');
const join = (items, render) => items.map(render).join('');
function symbol(kind) {
    let g = '';
    const bars = (values) => join(values, (v, i) => box(6 + i * 13, 49 - v, 11, v, blue));
    const dots = (i, y, fill) => repeat(5, (j) => dot(11 + 11 * j + i, y + [-1, 2, 0, -2, 0][j], fill, 3.5));
    switch (kind) {
        case 'distribution':
            g = bars([10, 22, 40, 33, 19, 8]);
            break;
        case 'two':
            g = dots(0, 15, blue) + dots(19, 37, rust);
            break;
        case 'three':
            g = join([16, 27, 40], (v, i) => box(9 + i * 25, 49 - v, 16, v, [blue, teal, rust][i]));
            break;
        case 'count':
            g = join([53, 23], (v, i) => box(5, 7 + i * 23, 78, 15, '#c4dbef') + box(5, 7 + i * 23, v, 15, blue));
            break;
        case 'scatter':
            g = join([43, 32, 39, 19, 28, 10, 16, 6], (y, i) => dot(8 + i * 10, y));
            break;
        case 'number':
            g =
                line(6, 46, 84, 6, blue, 3) +
                [0, 1, 2, 3, 4, 5].map((i) => dot(10 + i * 10, [39, 43, 29, 19, 27, 14][i], ink, 3)).join('') +
                line(72, 12, 72, 51, rust, 2, '4 3') +
                dot(72, 12, rust, 5);
            break;
        case 'yesno':
            g =
                '<path d="M4 46 C53 46 28 8 80 8" fill="none" stroke="#1169b2" stroke-width="4"/>' +
                dot(10, 46, ink) +
                dot(74, 8, rust);
            break;
        case 'combine':
            g =
                repeat(3, (i) => line(16, 9 + 18 * i, 63, 27, ink, 2) + box(5, 3 + 18 * i, 14, 12, blue)) +
                dot(68, 27, rust, 10);
            break;
        case 'time':
            g = join(
                [39, 24, 31, 11, 24, 16, 5],
                (y, i, a) =>
                    (i ? line(6 + (i - 1) * 12, a[i - 1], 6 + i * 12, y, teal, 2.5) : '') +
                    dot(6 + i * 12, y, teal, 3)
            );
            break;
        case 'grid':
            g =
                box(5, 4, 76, 45, '#e0eefc') +
                box(5, 4, 76, 12, blue) +
                line(28, 4, 28, 49, 'white', 3) +
                line(54, 4, 54, 49, 'white', 3) +
                line(5, 31, 81, 31, 'white', 3);
            break;
        case 'inspect':
            g =
                dot(35, 23, blue, 20) +
                dot(35, 23, 'white', 16) +
                line(49, 37, 65, 51, blue, 6) +
                line(24, 23, 33, 31, teal, 4) +
                line(31, 31, 46, 15, teal, 4);
            break;
        case 'merge':
            g = box(6, 7, 46, 26, '#bfddf5') + box(35, 22, 46, 26, teal) + box(35, 22, 17, 11, blue);
            break;
        case 'text':
            g = join([63, 41, 73, 54], (w, i) => box(6, 7 + i * 12, w, 6, i === 1 ? rust : blue));
            break;
        case 'paired':
            g = join([[39, 12], [15, 23], [47, 35]], ([a, b]) =>
                line(18, a, 70, b, ink, 2) + dot(18, a, blue) + dot(70, b, rust));
            break;
        case 'route':
            g =
                line(22, 27, 42, 27, ink, 2) +
                line(42, 10, 42, 44, ink, 2) +
                line(42, 10, 70, 10, ink, 2) +
                line(42, 44, 70, 44, ink, 2) +
                dot(20, 27, blue, 9) +
                box(59, 3, 15, 15, rust) +
                dot(66, 44, teal, 8);
            break;
    }
    return svg(88, 54, g);
}

export { blue, rust, ink, teal, rule, svg, line, box, dot, label, repeat, join, symbol };
