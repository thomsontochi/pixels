// The 16 colours every board is painted with. Must match app/art/palette.go.
export const PALETTE = [
    { name: 'ink', hex: '#1a1c2c' },
    { name: 'plum', hex: '#5d275d' },
    { name: 'crimson', hex: '#b13e53' },
    { name: 'orange', hex: '#ef7d57' },
    { name: 'gold', hex: '#ffcd75' },
    { name: 'lime', hex: '#a7f070' },
    { name: 'green', hex: '#38b764' },
    { name: 'teal', hex: '#257179' },
    { name: 'navy', hex: '#29366f' },
    { name: 'blue', hex: '#3b5dc9' },
    { name: 'sky', hex: '#41a6f6' },
    { name: 'cyan', hex: '#73eff7' },
    { name: 'white', hex: '#f4f4f4' },
    { name: 'silver', hex: '#94b0c2' },
    { name: 'slate', hex: '#566c86' },
    { name: 'charcoal', hex: '#333c57' },
] as const;

/** Palette as 16 RGBA floats for the shaders' `palette` uniform. */
export function paletteFloats(): Float32Array<ArrayBuffer> {
    const out = new Float32Array(64);
    PALETTE.forEach(({ hex }, i) => {
        out[i * 4] = parseInt(hex.slice(1, 3), 16) / 255;
        out[i * 4 + 1] = parseInt(hex.slice(3, 5), 16) / 255;
        out[i * 4 + 2] = parseInt(hex.slice(5, 7), 16) / 255;
        out[i * 4 + 3] = 1;
    });
    return out;
}

/** Perceived brightness (0-1) of each palette colour; the terrain lifts brighter colours higher. */
export const LUMINANCE = PALETTE.map(({ hex }) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
});

/**
 * Board state shared by the renderers: 4 floats per square.
 * [target colour, current colour (-1 = empty), painted at (seconds, performance clock), unused]
 */
export function createCells(target: string): Float32Array<ArrayBuffer> {
    const cells = new Float32Array(target.length * 4);
    for (let i = 0; i < target.length; i++) {
        cells[i * 4] = parseInt(target[i], 16);
        cells[i * 4 + 1] = -1;
    }
    return cells;
}

export const now = () => performance.now() / 1000;

/** Draws a target string into a small 2D canvas, for thumbnails. */
export function drawThumbnail(canvas: HTMLCanvasElement, target: string, width: number, scale: number) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    for (let i = 0; i < target.length; i++) {
        ctx.fillStyle = PALETTE[parseInt(target[i], 16)].hex;
        ctx.fillRect((i % width) * scale, Math.floor(i / width) * scale, scale, scale);
    }
}
