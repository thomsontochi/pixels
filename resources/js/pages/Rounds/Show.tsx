import { Head, Link } from '@inertiajs/react';
import { useEchoPublic } from '@laravel/echo-react';
import { useEffect, useRef, useState } from 'react';

import { createCells } from '../../canvas/palette';
import { type Renderer, createTerrain } from '../../canvas/renderer';

interface Round {
    id: number;
    name: string;
    width: number;
    height: number;
    target: string;
    caption: string | null;
}

interface Props {
    next: { id: number; name: string } | null;
    round: Round;
    credits: { name: string; pixels: number }[];
    timelapse: [number, number, number][];
    painters: number;
    seconds: number;
}

const REPLAY_SECONDS = 8;

export default function Show({ next: initialNext, round, credits, timelapse, painters, seconds }: Props) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const renderer = useRef<Renderer | null>(null);
    const cells = useRef(createCells(round.target));
    const [replaying, setReplaying] = useState(false);
    const [next, setNext] = useState(initialNext);

    // Claude draws the next picture right after a round seals; show it the moment it's ready.
    useEchoPublic<{ round_id: number; name: string }>('rounds', 'RoundStarted', (e) => setNext({ id: e.round_id, name: e.name }));

    function finish() {
        const c = cells.current;
        for (let i = 0; i < round.width * round.height; i++) c[i * 4 + 1] = c[i * 4];
    }

    useEffect(() => {
        finish();
        let disposed = false;
        void createTerrain(canvas.current!, { columns: round.width, rows: round.height, cells: cells.current }).then((r) => {
            if (disposed) return r.dispose();
            renderer.current = r;
        });
        return () => {
            disposed = true;
            renderer.current?.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [round.id]);

    // Replays every paint in order, sped up, over the risen terrain.
    function replay() {
        const c = cells.current;
        for (let i = 0; i < round.width * round.height; i++) c[i * 4 + 1] = -1;
        renderer.current?.sync();
        setReplaying(true);

        const started = performance.now();
        let done = 0;
        const step = () => {
            const upTo = Math.min(timelapse.length, Math.ceil(((performance.now() - started) / 1000 / REPLAY_SECONDS) * timelapse.length));
            for (; done < upTo; done++) {
                const [x, y, color] = timelapse[done];
                c[(y * round.width + x) * 4 + 1] = color;
            }
            renderer.current?.sync();
            if (done < timelapse.length) requestAnimationFrame(step);
            else {
                finish();
                renderer.current?.sync();
                setReplaying(false);
            }
        };
        requestAnimationFrame(step);
    }

    const minutes = Math.max(1, Math.round(seconds / 60));
    const shareText = round.caption ?? `${painters} strangers just painted “${round.name}” together, one pixel at a time.`;
    const shareUrl = typeof window === 'undefined' ? '' : `${window.location.origin}/rounds/${round.id}`;
    const shown = credits.slice(0, 8);

    return (
        <>
            <Head title={`${round.name} · pixels`} />
            <div className="relative h-screen min-h-[640px] overflow-hidden bg-white font-sans text-[#1b1b18]">
                <canvas ref={canvas} aria-label={`${round.name}, finished, as a rolling field of dots`} className="absolute inset-0 size-full" />

                <header className="absolute inset-x-7 top-6 flex items-baseline justify-between gap-4">
                    <div className="flex items-baseline gap-2.5">
                        <Link href="/" className="text-lg font-medium tracking-tight">
                            pixels
                        </Link>
                        <span className="text-[13px] text-[#706f6c]">Round {round.id} · sealed</span>
                    </div>
                    <Link href="/rounds" className="text-[13px] text-[#706f6c] underline decoration-[#1b1b18]/20 underline-offset-4 hover:decoration-[#1b1b18]">
                        Gallery
                    </Link>
                </header>

                <div className="absolute top-[72px] left-1/2 flex w-[min(640px,calc(100%-32px))] -translate-x-1/2 flex-col gap-2.5 text-center">
                    <h1 className="text-[clamp(32px,4vw,52px)] leading-[1.05] font-medium tracking-tight">{round.name}</h1>
                    <p className="text-[15px] leading-relaxed text-[#706f6c]">{round.caption ?? 'Claude is writing a caption for this one…'}</p>
                    {round.caption && <span className="text-xs text-[#706f6c]">Caption by Claude</span>}
                    <div className="mt-2 flex items-center justify-center gap-3 text-[13px]">
                        {next ? (
                            <>
                                <span className="text-[#706f6c]">
                                    Next up, chosen by Claude: <span className="font-medium text-[#1b1b18]">{next.name}</span>
                                </span>
                                <Link href="/" className="rounded-full bg-[#1b1b18] px-3.5 py-1.5 font-medium text-white">
                                    Start painting
                                </Link>
                            </>
                        ) : (
                            <span className="flex items-center gap-2 text-[#706f6c]">
                                <span className="size-2 animate-pulse rounded-full bg-[#ef7d57]" />
                                Claude is choosing the next picture…
                            </span>
                        )}
                    </div>
                </div>

                <div className="absolute bottom-6 left-1/2 flex w-[min(920px,calc(100%-32px))] -translate-x-1/2 flex-wrap gap-4 rounded-[18px] border border-[#e3e3e0] bg-white/90 p-4 backdrop-blur">
                    <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
                        <span className="text-xs text-[#706f6c]">Painted together by</span>
                        <div className="flex flex-wrap gap-1.5">
                            {shown.map((c) => (
                                <span key={c.name} className="inline-flex items-center gap-1.5 rounded-full border border-[#e3e3e0] px-2.5 py-1 text-[13px]">
                                    {c.name} <span className="text-[#706f6c]">{c.pixels} px</span>
                                </span>
                            ))}
                            {credits.length > shown.length && (
                                <span className="px-1 py-1 text-[13px] text-[#706f6c]">+ {credits.length - shown.length} more</span>
                            )}
                        </div>
                        <span className="text-xs text-[#706f6c]">
                            {painters} {painters === 1 ? 'painter' : 'painters'} · {timelapse.length} paints · {minutes} min
                        </span>
                    </div>

                    <div className="flex flex-[0_1_200px] flex-col justify-end gap-2">
                        <button
                            type="button"
                            onClick={replay}
                            disabled={replaying}
                            className="h-10 rounded-[10px] border border-[#e3e3e0] bg-white text-[13px] disabled:opacity-60"
                        >
                            {replaying ? 'Replaying…' : 'Replay timelapse'}
                        </button>
                        <a
                            href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex h-10 items-center justify-center rounded-[10px] bg-[#1b1b18] text-[13px] font-medium text-white"
                        >
                            Share on X
                        </a>
                    </div>
                </div>
            </div>
        </>
    );
}
