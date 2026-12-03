import { Form, Head, Link, router } from '@inertiajs/react';
import { useEchoPublic } from '@laravel/echo-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { BRUSHES, type Brush, squaresFor } from '../canvas/brush';
import { PALETTE, createCells, drawThumbnail, now } from '../canvas/palette';
import { DEFAULT_INSETS, type Insets, type Layout, type Renderer, boardLayout, createBoard } from '../canvas/renderer';
import Wizard, { type Progress, type WizardHandle } from '../components/Wizard';

interface Round {
    id: number;
    name: string;
    width: number;
    height: number;
    target: string;
}

interface Pixel {
    x: number;
    y: number;
    color: number;
    painter: string;
}

interface Props {
    round: Round;
    pixels: Pixel[];
    nickname: string;
    ink: number;
    inkMax: number;
    inkPerSec: number;
}

interface Hover {
    square: number;
    x: number;
    y: number;
}

/** Brush positions waiting to be sent, and what the squares looked like before, in case the server says no. */
interface Batch {
    points: [number, number][];
    color: number;
    brush: Brush;
    before: { square: number; value: number; painter: string }[];
}

// A drag is sent in small batches rather than one request per square.
const FLUSH_MS = 120;

// The palette docks to either side (the board shrinks to make room) or floats where it's dropped.
type Dock = { side: 'left' } | { side: 'right' } | { side: 'float'; x: number; y: number };
const PANEL_WIDTH = 288;
const SNAP_DISTANCE = 140;
const DOCK_KEY = 'pixels.dock';

function savedDock(): Dock {
    try {
        const saved = JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null') as Dock | null;
        if (saved && (saved.side === 'left' || saved.side === 'right' || saved.side === 'float')) return saved;
    } catch {
        // Storage can be unavailable (private mode); fall back to the default.
    }
    return { side: 'right' };
}

function insetsFor(dock: Dock): Insets {
    if (dock.side === 'left') return { ...DEFAULT_INSETS, left: PANEL_WIDTH + 32 };
    if (dock.side === 'right') return { ...DEFAULT_INSETS, right: PANEL_WIDTH + 32 };
    return DEFAULT_INSETS;
}

function xsrfToken(): string {
    const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : '';
}

export default function Board({ round, pixels, nickname, ink, inkMax, inkPerSec }: Props) {
    const page = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const renderer = useRef<Renderer | null>(null);
    const wizard = useRef<WizardHandle>(null);
    const cells = useRef(createCells(round.target));
    const painters = useRef<string[]>([]);

    // The tank level at a moment in time; it refills continuously from there.
    const tank = useRef({ level: ink, at: Date.now() });
    const batch = useRef<Batch | null>(null);
    const flushTimer = useRef(0);
    const dragging = useRef(false);
    const lastSquare = useRef(-1);

    const [color, setColor] = useState(4);
    const [brush, setBrush] = useState<Brush>('pixel');
    const [error, setError] = useState('');
    const [clock, setClock] = useState(Date.now());
    const [hover, setHover] = useState<Hover | null>(null);
    const [layout, setLayout] = useState<Layout>({ cell: 0, ox: 0, oy: 0 });
    const [dock, setDock] = useState<Dock>(savedDock);
    const [moving, setMoving] = useState<{ dx: number; dy: number } | null>(null);
    const insets = insetsFor(dock);
    const [progress, setProgress] = useState<Progress & { painters: number }>({ painted: 0, wrong: 0, matched: 0, total: 1, painters: 0 });

    const total = round.width * round.height;

    const inkNow = useCallback(
        () => Math.min(inkMax, tank.current.level + ((Date.now() - tank.current.at) / 1000) * inkPerSec),
        [inkMax, inkPerSec],
    );

    const recount = useCallback(() => {
        const c = cells.current;
        let painted = 0;
        let matched = 0;
        for (let i = 0; i < total; i++) {
            if (c[i * 4 + 1] < 0) continue;
            painted++;
            if (c[i * 4 + 1] === c[i * 4]) matched++;
        }
        setProgress({ painted, wrong: painted - matched, matched, total, painters: new Set(painters.current.filter(Boolean)).size });
    }, [total]);

    // Writes one square; the renderer animates it in from the moment it was painted.
    const apply = useCallback((square: number, value: number, painter: string, animate: boolean) => {
        const c = cells.current;
        if (c[square * 4 + 1] === value && painters.current[square] === painter) return;
        c[square * 4 + 1] = value;
        c[square * 4 + 2] = animate ? now() : 0;
        painters.current[square] = painter;
    }, []);

    // Redraws the ink bar as it refills.
    useEffect(() => {
        const timer = setInterval(() => setClock(Date.now()), 100);
        return () => clearInterval(timer);
    }, []);

    // Keeps the wizard and the hover maths in step with the board's size and the palette's dock.
    useEffect(() => {
        const el = page.current!;
        const measure = () => setLayout(boardLayout(el.clientWidth, el.clientHeight, round.width, round.height, insets));
        measure();
        renderer.current?.setInsets(insets);
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [round.width, round.height, insets.left, insets.right]);

    // Dragging the palette by its handle; dropping near an edge docks it there.
    useEffect(() => {
        if (!moving) return;
        const follow = (event: PointerEvent) => setDock({ side: 'float', x: event.clientX - moving.dx, y: event.clientY - moving.dy });
        const drop = (event: PointerEvent) => {
            const width = window.innerWidth;
            const next: Dock =
                event.clientX < SNAP_DISTANCE
                    ? { side: 'left' }
                    : event.clientX > width - SNAP_DISTANCE
                      ? { side: 'right' }
                      : {
                            side: 'float',
                            x: Math.min(Math.max(8, event.clientX - moving.dx), width - PANEL_WIDTH - 8),
                            y: Math.min(Math.max(8, event.clientY - moving.dy), window.innerHeight - 120),
                        };
            setDock(next);
            setMoving(null);
            try {
                localStorage.setItem(DOCK_KEY, JSON.stringify(next));
            } catch {
                // Not saving the position is fine.
            }
        };
        window.addEventListener('pointermove', follow);
        window.addEventListener('pointerup', drop, { once: true });
        return () => {
            window.removeEventListener('pointermove', follow);
            window.removeEventListener('pointerup', drop);
        };
    }, [moving]);

    function grab(event: React.PointerEvent<HTMLButtonElement>) {
        const panel = event.currentTarget.closest('[data-panel]')!.getBoundingClientRect();
        setMoving({ dx: event.clientX - panel.left, dy: event.clientY - panel.top });
    }

    // Start the renderer once per round.
    useEffect(() => {
        cells.current = createCells(round.target);
        painters.current = [];
        for (const p of pixels) apply(p.y * round.width + p.x, p.color, p.painter, false);
        recount();

        let disposed = false;
        void createBoard(canvas.current!, { columns: round.width, rows: round.height, cells: cells.current }).then((r) => {
            if (disposed) return r.dispose();
            r.setInsets(insetsFor(savedDock()));
            renderer.current = r;
        });
        return () => {
            disposed = true;
            renderer.current?.dispose();
            renderer.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [round.id]);

    // When the page props change (joining, for one), fold any squares in without replaying animations.
    useEffect(() => {
        for (const p of pixels) apply(p.y * round.width + p.x, p.color, p.painter, false);
        renderer.current?.sync();
        recount();
    }, [pixels, apply, recount, round.width]);

    useEchoPublic<{ squares: [number, number][]; color: number; painter: string }>(`rounds.${round.id}`, 'PixelsPainted', (e) => {
        if (e.painter === nickname) return; // our own strokes are already on screen
        for (const [x, y] of e.squares) apply(y * round.width + x, e.color, e.painter, true);
        renderer.current?.sync();
        recount();
        const [x] = e.squares[0] ?? [0];
        wizard.current?.cheer(layout.ox + (x + 0.5) * layout.cell, PALETTE[e.color].hex, e.squares.length);
    });

    useEchoPublic<{ round_id: number }>(`rounds.${round.id}`, 'RoundSealed', (e) => {
        setTimeout(() => router.visit(`/rounds/${e.round_id}`), 1500);
    });

    const flush = useCallback(async () => {
        clearTimeout(flushTimer.current);
        flushTimer.current = 0;
        const sent = batch.current;
        batch.current = null;
        if (!sent) return;

        const response = await fetch('/pixels', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                'X-XSRF-TOKEN': xsrfToken(),
            },
            body: JSON.stringify({ points: sent.points, color: sent.color, brush: sent.brush }),
        }).catch(() => null);

        if (response?.ok) {
            const body: { ink: number; sealed: boolean } = await response.json();
            // Trust the server's tank, minus anything we've painted since this batch left.
            const unsent = batch.current ? (batch.current as Batch).before.length : 0;
            tank.current = { level: body.ink - unsent, at: Date.now() };
            if (body.sealed) setTimeout(() => router.visit(`/rounds/${round.id}`), 1500);
            return;
        }

        // The server said no: put the squares back and show why.
        for (const b of sent.before) apply(b.square, b.value, b.painter, false);
        renderer.current?.sync();
        recount();
        const body = await response?.json().catch(() => null);
        const errors: Record<string, string[] | string> = body?.errors ?? {};
        const first = Object.values(errors)[0];
        setError((Array.isArray(first) ? first[0] : first) ?? 'That paint didn’t stick. Try again.');
        if ('ink' in errors) tank.current = { level: 0, at: Date.now() };
    }, [apply, recount, round.id]);

    // Paints wherever the brush touches, as far as the ink allows, and queues it for the server.
    function paintAt(square: number) {
        const x = square % round.width;
        const y = Math.floor(square / round.width);
        const covered = squaresFor(brush, cells.current, round.width, round.height, x, y).filter(
            (s) => cells.current[s * 4 + 1] !== color,
        );
        if (covered.length === 0) return;

        const afford = Math.floor(inkNow());
        if (afford < 1) {
            setError('Out of ink. It refills in a moment.');
            return;
        }
        const squares = covered.slice(0, afford);

        if (batch.current && (batch.current.color !== color || batch.current.brush !== brush)) void flush();
        batch.current ??= { points: [], color, brush, before: [] };
        batch.current.points.push([x, y]);
        for (const s of squares) {
            batch.current.before.push({ square: s, value: cells.current[s * 4 + 1], painter: painters.current[s] ?? '' });
            apply(s, color, nickname, true);
        }
        tank.current = { level: inkNow() - squares.length, at: Date.now() };

        renderer.current?.sync();
        recount();
        setError('');
        wizard.current?.cheer(layout.ox + (x + 0.5) * layout.cell, PALETTE[color].hex, squares.length);

        if (batch.current.points.length >= 50) void flush();
        else if (!flushTimer.current) flushTimer.current = window.setTimeout(() => void flush(), FLUSH_MS);
    }

    function squareAt(event: React.PointerEvent<HTMLCanvasElement>): number {
        const box = event.currentTarget.getBoundingClientRect();
        const x = Math.floor((event.clientX - box.left - layout.ox) / layout.cell);
        const y = Math.floor((event.clientY - box.top - layout.oy) / layout.cell);
        return x >= 0 && x < round.width && y >= 0 && y < round.height ? y * round.width + x : -1;
    }

    function down(event: React.PointerEvent<HTMLCanvasElement>) {
        const square = squareAt(event);
        if (square < 0) return;
        if (!nickname) return setError('Pick a nickname first.');
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = brush !== 'splash'; // splash is one bucket per click
        lastSquare.current = square;
        paintAt(square);
    }

    function move(event: React.PointerEvent<HTMLCanvasElement>) {
        const square = squareAt(event);
        if (dragging.current && square >= 0 && square !== lastSquare.current) {
            // A fast drag jumps several squares between events: paint every square on the line between.
            for (const s of line(lastSquare.current, square, round.width)) paintAt(s);
            lastSquare.current = square;
        }
        if (square < 0) return setHover(null);
        if (hover?.square === square) return;
        const box = event.currentTarget.getBoundingClientRect();
        setHover({ square, x: event.clientX - box.left, y: event.clientY - box.top });
    }

    function up() {
        dragging.current = false;
        lastSquare.current = -1;
        void flush();
    }

    const pct = Math.floor((progress.matched / total) * 100);
    const level = Math.min(inkMax, tank.current.level + ((clock - tank.current.at) / 1000) * inkPerSec);
    const drops = Math.max(0, Math.floor(level));
    const preview = hover ? squaresFor(brush, cells.current, round.width, round.height, hover.square % round.width, Math.floor(hover.square / round.width)) : [];

    return (
        <>
            <Head title={`${round.name} · pixels`} />
            <div ref={page} className="relative h-screen min-h-[640px] overflow-hidden bg-white font-sans text-[#1b1b18]">
                <canvas
                    ref={canvas}
                    onPointerDown={down}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    onPointerLeave={() => setHover(null)}
                    aria-label={`Shared painting board for ${round.name}`}
                    className="absolute inset-0 size-full cursor-crosshair touch-none"
                />

                {preview.map((s) => (
                    <div
                        key={s}
                        className="pointer-events-none absolute border border-[#1b1b18]/70"
                        style={{
                            left: layout.ox + (s % round.width) * layout.cell,
                            top: layout.oy + Math.floor(s / round.width) * layout.cell,
                            width: layout.cell,
                            height: layout.cell,
                        }}
                    />
                ))}

                <Wizard ref={wizard} progress={progress} groundY={layout.oy + layout.cell * round.height} range={[layout.ox, layout.ox + layout.cell * round.width]} />

                <header className="pointer-events-none absolute inset-x-7 top-6 flex items-baseline justify-between gap-4">
                    <div className="flex items-baseline gap-2.5">
                        <span className="text-lg font-medium tracking-tight">pixels</span>
                        <span className="text-[13px] text-[#706f6c]">
                            Round {round.id} · {round.name}
                        </span>
                    </div>
                    <div className="pointer-events-auto flex items-center gap-4 text-[13px] text-[#706f6c]">
                        <span className="flex items-center gap-1.5">
                            <span className="size-[7px] rounded-full bg-[#38b764]" />
                            {progress.painters} {progress.painters === 1 ? 'painter' : 'painters'}
                        </span>
                        <span className="font-medium text-[#1b1b18]">{pct}%</span>
                        <Link href="/rounds" className="underline decoration-[#1b1b18]/20 underline-offset-4 hover:decoration-[#1b1b18]">
                            Gallery
                        </Link>
                    </div>
                </header>

                {hover && <Tooltip hover={hover} cells={cells.current} painters={painters.current} width={round.width} />}

                {moving && (
                    <>
                        <div className="pointer-events-none absolute inset-y-0 left-0 w-[140px] bg-[#1b1b18]/[0.04]" />
                        <div className="pointer-events-none absolute inset-y-0 right-0 w-[140px] bg-[#1b1b18]/[0.04]" />
                    </>
                )}

                <div
                    data-panel
                    className={`absolute flex max-h-[calc(100%-88px)] flex-col gap-3 overflow-y-auto rounded-[18px] border border-[#e3e3e0] bg-white/90 p-3 backdrop-blur ${moving ? 'shadow-lg' : ''}`}
                    style={{
                        width: PANEL_WIDTH,
                        ...(dock.side === 'left' ? { left: 16, top: 72 } : dock.side === 'right' ? { right: 16, top: 72 } : { left: dock.x, top: dock.y }),
                    }}
                >
                    <button
                        type="button"
                        onPointerDown={grab}
                        aria-label="Move the palette. Drop it near the left or right edge to dock it."
                        className="flex cursor-grab items-center justify-between gap-2 rounded-lg px-1 text-xs text-[#706f6c] active:cursor-grabbing"
                    >
                        <span className="flex items-center gap-2">
                            <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden>
                                <circle cx="3" cy="3" r="1.5" />
                                <circle cx="9" cy="3" r="1.5" />
                                <circle cx="3" cy="8" r="1.5" />
                                <circle cx="9" cy="8" r="1.5" />
                                <circle cx="3" cy="13" r="1.5" />
                                <circle cx="9" cy="13" r="1.5" />
                            </svg>
                            Palette
                        </span>
                        <span>drag to move</span>
                    </button>

                    <Draft round={round} onPeek={(on) => renderer.current?.setPeek(on)} />

                    {nickname ? (
                        <>
                            <InkTank drops={drops} max={inkMax} color={PALETTE[color].hex} nickname={nickname} />
                            <div className="flex flex-wrap gap-1.5">
                                {BRUSHES.map((b) => (
                                    <button
                                        key={b.id}
                                        type="button"
                                        aria-pressed={brush === b.id}
                                        onClick={() => setBrush(b.id)}
                                        className={`h-8 rounded-full border px-3 text-xs ${brush === b.id ? 'border-[#1b1b18] bg-[#1b1b18] text-white' : 'border-[#e3e3e0] bg-white text-[#1b1b18]'}`}
                                    >
                                        {b.label} <span className="opacity-60">· {b.cost}</span>
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <JoinForm />
                    )}

                    <div className="grid grid-cols-8 gap-1.5">
                        {PALETTE.map((swatch, i) => (
                            <span key={swatch.hex} className="group relative flex justify-center">
                                <button
                                    type="button"
                                    aria-label={swatch.name}
                                    aria-pressed={i === color}
                                    onClick={() => setColor(i)}
                                    className={`size-7 rounded-full border-2 shadow-[0_0_0_1px_#e3e3e0] transition-transform ${i === color ? 'scale-110 border-[#1b1b18]' : 'border-white'}`}
                                    style={{ background: swatch.hex }}
                                />
                                {/* Colour name on hover or keyboard focus. */}
                                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-md bg-[#1b1b18] px-2 py-1 text-[11px] whitespace-nowrap text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                                    {swatch.name}
                                </span>
                            </span>
                        ))}
                    </div>
                    {error && <p className="text-xs text-[#b13e53]">{error}</p>}
                </div>
            </div>
        </>
    );
}

/** Squares on a straight line from one square to another, excluding the first. */
function line(from: number, to: number, width: number): number[] {
    if (from < 0) return [to];
    const x0 = from % width;
    const y0 = Math.floor(from / width);
    const x1 = to % width;
    const y1 = Math.floor(to / width);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const squares: number[] = [];
    for (let i = 1; i <= steps; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / steps);
        const y = Math.round(y0 + ((y1 - y0) * i) / steps);
        squares.push(y * width + x);
    }
    return squares;
}

/** The painter's ink: fills with their chosen colour and visibly refills. */
function InkTank({ drops, max, color, nickname }: { drops: number; max: number; color: string; nickname: string }) {
    const low = drops < 5;
    return (
        <div className="flex items-center gap-2.5 text-[13px] text-[#706f6c]" role="meter" aria-label="Ink" aria-valuemin={0} aria-valuemax={max} aria-valuenow={drops}>
            <span className="font-medium text-[#1b1b18]">{nickname}</span>
            <span className="text-xs">Ink</span>
            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#f1f1ee] shadow-[inset_0_0_0_1px_#e3e3e0]">
                <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${(drops / max) * 100}%`, background: color }} />
            </div>
            <span className={`w-14 text-xs tabular-nums ${low ? 'text-[#b13e53]' : 'text-[#706f6c]'}`}>
                {low ? 'Refilling' : `${drops} / ${max}`}
            </span>
        </div>
    );
}

function JoinForm() {
    return (
        <Form action="/painters" method="post" className="flex flex-col gap-2">
            {({ errors, processing }) => (
                <>
                    <label htmlFor="nickname" className="text-[13px] text-[#706f6c]">
                        Nickname
                    </label>
                    <input
                        id="nickname"
                        name="nickname"
                        placeholder="ada_codes"
                        maxLength={16}
                        autoComplete="off"
                        className="h-9 min-w-0 rounded-[10px] border border-[#e3e3e0] px-3 text-sm"
                    />
                    <button
                        disabled={processing}
                        className="h-9 rounded-[10px] bg-[#1b1b18] px-3.5 text-sm font-medium text-white disabled:opacity-60"
                    >
                        Start painting
                    </button>
                    {errors.nickname && <span className="text-xs text-[#b13e53]">{errors.nickname}</span>}
                </>
            )}
        </Form>
    );
}

function Draft({ round, onPeek }: { round: Round; onPeek: (on: boolean) => void }) {
    const thumb = useRef<HTMLCanvasElement>(null);
    useEffect(() => drawThumbnail(thumb.current!, round.target, round.width, 2), [round]);

    return (
        <button
            type="button"
            onPointerDown={() => onPeek(true)}
            onPointerUp={() => onPeek(false)}
            onPointerLeave={() => onPeek(false)}
            aria-label="Hold to preview the finished picture"
            className="flex cursor-pointer flex-col items-center gap-1"
        >
            <canvas ref={thumb} width={round.width * 2} height={round.height * 2} className="aspect-[8/5] w-full rounded-md [image-rendering:pixelated]" />
            <span className="text-[11px] text-[#706f6c]">Hold to peek</span>
        </button>
    );
}

function Tooltip({ hover, cells, painters, width }: { hover: Hover; cells: Float32Array<ArrayBuffer>; painters: string[]; width: number }) {
    const goal = cells[hover.square * 4];
    const current = cells[hover.square * 4 + 1];
    const at = `(${hover.square % width}, ${Math.floor(hover.square / width)})`;
    const text =
        current < 0
            ? `${at} · paint ${PALETTE[goal].name}`
            : current !== goal
              ? `${at} · wrong · should be ${PALETTE[goal].name} · by ${painters[hover.square]}`
              : `${at} · correct · by ${painters[hover.square]}`;

    return (
        <div
            className="pointer-events-none absolute rounded-lg border border-[#e3e3e0] bg-white/95 px-2.5 py-1.5 text-xs whitespace-nowrap"
            style={{ left: hover.x + 14, top: hover.y - 34 }}
        >
            {text}
        </div>
    );
}
