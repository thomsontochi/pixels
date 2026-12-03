import { draw, frameLoop, init, surface } from 'vgpu';

import boardShader from './board.wgsl';
import { LUMINANCE, PALETTE, now, paletteFloats } from './palette';
import terrainShader from './terrain.wgsl';

export const DOTS = 5;
const TERRAIN_U = 320;
const TERRAIN_V = 200;
const BLEND = {
    color: { src: 'one', dst: 'one-minus-src-alpha' },
    alpha: { src: 'one', dst: 'one-minus-src-alpha' },
} as const;

export interface Layout {
    cell: number;
    ox: number;
    oy: number;
}

export interface Renderer {
    /** Call after changing the cells array, so the GPU copy catches up. */
    sync(): void;
    /** Moves the board to make room for the docked palette. */
    setInsets(insets: Insets): void;
    setPeek(on: boolean): void;
    /** Restarts the terrain's rise-up intro. */
    replay(): void;
    dispose(): void;
}

interface Options {
    columns: number;
    rows: number;
    cells: Float32Array<ArrayBuffer>;
}

const idle: Renderer = { sync: () => undefined, setInsets: () => undefined, setPeek: () => undefined, replay: () => undefined, dispose: () => undefined };

/** Splits a flat float array into vec4 views, the shape vgpu expects for `array<vec4f, N>`. */
function vec4s(values: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer>[] {
    return Array.from({ length: values.length / 4 }, (_, i) => values.subarray(i * 4, i * 4 + 4));
}

/** Packs two squares per vec4 as (target * 32 + current + 1, painted at), matching readSquare() in the shaders. */
function packer(cells: Float32Array<ArrayBuffer>) {
    const packed = new Float32Array(cells.length / 2);
    const views = vec4s(packed);
    return () => {
        for (let i = 0; i < cells.length / 4; i++) {
            packed[i * 2] = cells[i * 4] * 32 + cells[i * 4 + 1] + 1;
            packed[i * 2 + 1] = cells[i * 4 + 2];
        }
        return { data: views };
    };
}

/** Space around the board kept clear for the header and the palette, in CSS pixels. */
export interface Insets {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

export const DEFAULT_INSETS: Insets = { top: 56, right: 24, bottom: 24, left: 24 };

/** Fits the board into the page, inside the insets. Values in CSS pixels. */
export function boardLayout(width: number, height: number, columns: number, rows: number, insets: Insets = DEFAULT_INSETS): Layout {
    const availableWidth = Math.max(1, width - insets.left - insets.right);
    const availableHeight = Math.max(1, height - insets.top - insets.bottom);
    const cell = Math.min(availableWidth / columns, availableHeight / rows);
    return {
        cell,
        ox: insets.left + (availableWidth - cell * columns) / 2,
        oy: insets.top + (availableHeight - cell * rows) / 2,
    };
}

export async function createBoard(canvas: HTMLCanvasElement, options: Options): Promise<Renderer> {
    try {
        return await boardGpu(canvas, options);
    } catch {
        return boardCanvas(canvas, options);
    }
}

export async function createTerrain(canvas: HTMLCanvasElement, options: Options): Promise<Renderer> {
    try {
        return await terrainGpu(canvas, options);
    } catch {
        return terrainCanvas(canvas, options);
    }
}

async function boardGpu(canvas: HTMLCanvasElement, { columns, rows, cells }: Options): Promise<Renderer> {
    const gpu = await init();
    const output = surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 0] });
    const pack = packer(cells);
    const board = draw(gpu, { shader: boardShader, vertices: 6, instances: columns * rows * DOTS * DOTS, blend: BLEND });
    await board.compile(output).catch((error: unknown) => {
        gpu.dispose();
        throw error;
    });

    let peek = 0;
    let insets = DEFAULT_INSETS;
    board.set({ cells: pack(), palette: { colors: vec4s(paletteFloats()) } });

    frameLoop(gpu, (frame) => {
        const dpr = output.dpr;
        const layout = boardLayout(output.size[0] / dpr, output.size[1] / dpr, columns, rows, insets);
        board.set({
            params: {
                resolution: output.size,
                origin: [layout.ox * dpr, layout.oy * dpr],
                cell: layout.cell * dpr,
                time: now(),
                columns,
                rows,
                peek,
                pixelRatio: dpr,
            },
        });
        frame.pass(output, board);
    });

    return {
        sync: () => board.set({ cells: pack() }),
        setInsets: (next) => (insets = next),
        setPeek: (on) => (peek = on ? 1 : 0),
        replay: () => undefined,
        dispose: () => gpu.dispose(),
    };
}

async function terrainGpu(canvas: HTMLCanvasElement, { columns, rows, cells }: Options): Promise<Renderer> {
    const gpu = await init();
    const output = surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 0] });
    const pack = packer(cells);
    const terrain = draw(gpu, { shader: terrainShader, vertices: 6, instances: TERRAIN_U * TERRAIN_V, blend: BLEND });
    await terrain.compile(output).catch((error: unknown) => {
        gpu.dispose();
        throw error;
    });

    terrain.set({ cells: pack(), palette: { colors: vec4s(paletteFloats()) } });
    let start = now();

    frameLoop(gpu, (frame) => {
        const t = now() - start;
        terrain.set({
            params: {
                resolution: output.size,
                time: t,
                intro: 1 - (1 - Math.min(1, t / 2.6)) ** 3,
                reveal: Math.min(1, t / 3.2),
                pixelRatio: output.dpr,
                columns,
                rows,
                gridU: TERRAIN_U,
                gridV: TERRAIN_V,
            },
        });
        frame.pass(output, terrain);
    });

    return {
        sync: () => terrain.set({ cells: pack() }),
        setInsets: () => undefined,
        setPeek: () => undefined,
        replay: () => (start = now()),
        dispose: () => gpu.dispose(),
    };
}

/** Fallback for browsers without WebGPU: the same board, drawn with the 2D canvas API. */
function boardCanvas(canvas: HTMLCanvasElement, { columns, rows, cells }: Options): Renderer {
    const ctx = canvas.getContext('2d');
    if (!ctx) return idle;
    const count = columns * rows * DOTS * DOTS;
    const angle = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        angle[i] = Math.random() * Math.PI * 2;
        phase[i] = Math.random() * 100;
    }
    let peek = false;
    let insets = DEFAULT_INSETS;
    let raf = 0;

    const frame = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
        if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const { cell, ox, oy } = boardLayout(w, h, columns, rows, insets);
        const gap = cell / DOTS;
        const t = now();
        for (let c = 0; c < columns * rows; c++) {
            const goal = cells[c * 4];
            const current = cells[c * 4 + 1];
            const painted = peek || current >= 0;
            const wrong = !peek && current >= 0 && current !== goal;
            const ease = painted && !peek ? 1 - (1 - Math.min(1, Math.max(0, (t - cells[c * 4 + 2]) / 0.65))) ** 3 : 1;
            ctx.fillStyle = PALETTE[!peek && current >= 0 ? current : goal].hex;
            ctx.globalAlpha = painted ? (wrong ? 0.45 + 0.55 * Math.abs(Math.sin(t * 5)) : 1) : 0.5;
            const cx = ox + (c % columns) * cell;
            const cy = oy + Math.floor(c / columns) * cell;
            for (let k = 0; k < DOTS * DOTS; k++) {
                const i = c * DOTS * DOTS + k;
                const hx = cx + ((k % DOTS) + 0.5) * gap;
                const hy = cy + (Math.floor(k / DOTS) + 0.5) * gap;
                const wave = Math.sin((hx + hy * 0.6) * 0.004 - t * 0.9) * 2.2;
                let x = hx;
                let y = hy;
                let r = Math.max(0.75, gap * 0.17);
                if (painted) {
                    const fly = (1 - ease) * cell * 2.4;
                    x += Math.cos(angle[i]) * fly;
                    y += Math.sin(angle[i]) * fly + wave * 0.4;
                    r = gap * 0.34;
                } else {
                    x += Math.sin(t * 0.7 + phase[i]) * gap * 0.45;
                    y += Math.cos(t * 0.6 + phase[i]) * gap * 0.45 + wave;
                }
                ctx.fillRect(x - r, y - r, r * 2, r * 2);
            }
        }
        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return {
        sync: () => undefined,
        setInsets: (next) => (insets = next),
        setPeek: (on) => (peek = on),
        replay: () => undefined,
        dispose: () => cancelAnimationFrame(raf),
    };
}

/** Fallback terrain for browsers without WebGPU. */
function terrainCanvas(canvas: HTMLCanvasElement, { columns, rows, cells }: Options): Renderer {
    const ctx = canvas.getContext('2d');
    if (!ctx) return idle;
    const U = 144;
    const V = 90;
    let start = now();
    let raf = 0;

    const frame = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
        if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const t = now() - start;
        const intro = 1 - (1 - Math.min(1, t / 2.6)) ** 3;
        const reveal = Math.min(1, t / 3.2);
        const focal = h * 0.95;
        const horizon = h * 0.3;
        for (let j = 0; j < V; j++) {
            const v = j / (V - 1);
            if (1 - v > reveal * 1.05) continue;
            const z = 4 + (1 - v) * 16;
            const size = Math.max(1, Math.min(3.4, 13 / z));
            const fade = (1 - Math.max(0, (z - 4 - 16 * 0.55) / 8)) * intro;
            for (let i = 0; i < U; i++) {
                const u = i / (U - 1);
                const square = Math.min(rows - 1, Math.floor(v * rows)) * columns + Math.min(columns - 1, Math.floor(u * columns));
                const current = cells[square * 4 + 1];
                const painted = current >= 0;
                const color = painted ? current : cells[square * 4];
                const x = (u - 0.5) * 22 + Math.sin(t * 0.15) * 1.2;
                const swell = Math.sin(x * 0.35 + t * 0.8) * Math.cos(z * 0.3 - t * 0.6) * 0.35;
                const y = painted ? (swell + LUMINANCE[color] * 0.9) * intro : swell * intro * 0.3;
                const sx = w / 2 + (x * focal) / z;
                const sy = horizon + ((4.2 - y) * focal) / z;
                if (sx < -4 || sx > w + 4 || sy > h + 4) continue;
                ctx.globalAlpha = fade * (0.55 + LUMINANCE[color] * 0.45) * (painted ? 1 : 0.18);
                ctx.fillStyle = PALETTE[color].hex;
                ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
            }
        }
        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return {
        sync: () => undefined,
        setInsets: () => undefined,
        setPeek: () => undefined,
        replay: () => (start = now()),
        dispose: () => cancelAnimationFrame(raf),
    };
}
