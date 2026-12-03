// Mirrors handlers/pixels/brush.go, so the board can preview a stroke and show it instantly.
export type Brush = 'pixel' | 'brush' | 'splash';

export const BRUSHES: { id: Brush; label: string; cost: string }[] = [
    { id: 'pixel', label: 'Pixel', cost: '1 drop' },
    { id: 'brush', label: 'Brush 3×3', cost: 'up to 9' },
    { id: 'splash', label: 'Splash', cost: 'up to 24' },
];

const SPLASH_LIMIT = 24;

/** The squares one click paints. `cells` holds 4 floats per square: [target, current, ...]. */
export function squaresFor(brush: Brush, cells: Float32Array, width: number, height: number, x: number, y: number): number[] {
    if (brush === 'pixel') return [y * width + x];

    if (brush === 'brush') {
        const squares: number[] = [];
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx >= 0 && nx < width && ny >= 0 && ny < height) squares.push(ny * width + nx);
            }
        }
        return squares;
    }

    // Splash: flood-fill across neighbours that should be the same colour and aren't finished.
    const start = y * width + x;
    const goal = cells[start * 4];
    const seen = new Set([start]);
    const queue = [start];
    const squares: number[] = [];
    while (queue.length && squares.length < SPLASH_LIMIT) {
        const square = queue.shift()!;
        squares.push(square);
        const sx = square % width;
        const sy = Math.floor(square / width);
        for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ]) {
            const nx = sx + dx;
            const ny = sy + dy;
            const next = ny * width + nx;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height || seen.has(next)) continue;
            seen.add(next);
            if (cells[next * 4] === goal && cells[next * 4 + 1] !== goal) queue.push(next);
        }
    }
    return squares;
}
