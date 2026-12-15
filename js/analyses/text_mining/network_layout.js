// Weighted Fruchterman-Reingold with a reproducible start and bounded work
// for the browser. Render in pixel coordinates so text remains legible.
export function layoutNetwork(nodes, edges, width, height) {
    const n = nodes.length;
    const index = new Map(nodes.map((node, i) => [node.id, i]));
    const links = edges.map(e => [index.get(e.from), index.get(e.to), e.weight]);
    // Disconnected components otherwise crowd the outer margins and compress
    // the largest component when the complete drawing is fitted to the frame.
    const component = nodes.map((_, i) => i);
    for (const [i, j] of links) {
        const previous = component[j];
        if (component[i] === previous) continue;
        for (let k = 0; k < n; k++) {
            if (component[k] === previous) component[k] = component[i];
        }
    }
    const x = nodes.map((_, i) => Math.sqrt(1 + i) * Math.cos(i * 2.4));
    const y = nodes.map((_, i) => Math.sqrt(1 + i) * Math.sin(i * 2.4));
    const dx = new Float64Array(n);
    const dy = new Float64Array(n);
    const steps = Math.max(60, Math.min(340, Math.floor(1200000 / (n * n))));
    for (let step = 0; step < steps; step++) {
        for (let i = 0; i < n; i++) {
            dx[i] = -0.12 * x[i];
            dy[i] = -0.12 * y[i];
            for (let j = 0; j < i; j++) {
                const a = x[i] - x[j], b = y[i] - y[j];
                const repulsion = (component[i] === component[j] ? 1 : 0.2) / Math.max(0.0001, a * a + b * b);
                dx[i] += a * repulsion;
                dy[i] += b * repulsion;
                dx[j] -= a * repulsion;
                dy[j] -= b * repulsion;
            }
        }
        for (const [i, j, weight] of links) {
            const a = x[i] - x[j], b = y[i] - y[j];
            const attraction = Math.sqrt(a * a + b * b) * weight;
            dx[i] -= a * attraction;
            dy[i] -= b * attraction;
            dx[j] += a * attraction;
            dy[j] += b * attraction;
        }
        const temperature = 0.5 * (1 - step / steps);
        for (let i = 0; i < n; i++) {
            const scale = Math.min(1, temperature / Math.max(1e-6, Math.hypot(dx[i], dy[i])));
            x[i] += dx[i] * scale;
            y[i] += dy[i] * scale;
        }
    }
    function stretch(values, extent) {
        const min = Math.min(...values), span = Math.max(...values) - min;
        return values.map(value => span ? (value - min) * extent / span - extent / 2 : 0);
    }
    const ratio = Math.min(1.9, Math.max(0.48, width / Math.max(height - 40, 1)));
    const h = Math.max(height - 58, Math.sqrt(n * 5200 / ratio));
    const w = h * ratio;
    const px = stretch(x, w - 100), py = stretch(y, h - 84);
    // Relax collisions of circles and their centered labels after axis scaling.
    for (let pass = 0; pass < 60; pass++) {
        let moved = false;
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < i; j++) {
                const a = px[i] - px[j], b = py[i] - py[j];
                const overlapX = nodes[i].halfWidth + nodes[j].halfWidth + 6 - Math.abs(a);
                const overlapY = nodes[i].size + nodes[j].size + 10 - Math.abs(b);
                if (overlapX <= 0 || overlapY <= 0) continue;
                moved = true;
                if (overlapX < overlapY) {
                    const shift = (a < 0 ? -1 : 1) * (overlapX + 0.1) / 2;
                    px[i] += shift;
                    px[j] -= shift;
                } else {
                    const shift = (b < 0 ? -1 : 1) * (overlapY + 0.1) / 2;
                    py[i] += shift;
                    py[j] -= shift;
                }
            }
        }
        if (!moved) break;
    }
    return Object.fromEntries(nodes.map(({id}, i) => [id, {x: px[i], y: py[i]}]));
}
