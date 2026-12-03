import { Head, Link } from '@inertiajs/react';
import { useEffect, useRef } from 'react';

import { drawThumbnail } from '../../canvas/palette';

interface Round {
    id: number;
    name: string;
    width: number;
    height: number;
    target: string;
    caption: string | null;
    sealed_at: string;
}

export default function Index({ rounds }: { rounds: Round[] }) {
    return (
        <>
            <Head title="Gallery · pixels" />
            <div className="min-h-screen bg-white px-7 py-6 font-sans text-[#1b1b18]">
                <header className="mx-auto flex max-w-6xl items-baseline justify-between gap-4">
                    <div className="flex items-baseline gap-2.5">
                        <Link href="/" className="text-lg font-medium tracking-tight">
                            pixels
                        </Link>
                        <span className="text-[13px] text-[#706f6c]">Gallery</span>
                    </div>
                    <Link href="/" className="text-[13px] text-[#706f6c] underline decoration-[#1b1b18]/20 underline-offset-4 hover:decoration-[#1b1b18]">
                        Back to painting
                    </Link>
                </header>

                <main className="mx-auto mt-10 max-w-6xl">
                    {rounds.length === 0 ? (
                        <p className="text-[15px] text-[#706f6c]">No finished pictures yet. The first one lands here when every pixel matches.</p>
                    ) : (
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-6">
                            {rounds.map((round) => (
                                <Card key={round.id} round={round} />
                            ))}
                        </div>
                    )}
                </main>
            </div>
        </>
    );
}

function Card({ round }: { round: Round }) {
    const thumb = useRef<HTMLCanvasElement>(null);
    useEffect(() => drawThumbnail(thumb.current!, round.target, round.width, 6), [round]);

    return (
        <Link href={`/rounds/${round.id}`} className="group flex flex-col gap-2.5">
            <canvas
                ref={thumb}
                width={round.width * 6}
                height={round.height * 6}
                className="aspect-[8/5] w-full rounded-xl border border-[#e3e3e0] [image-rendering:pixelated] transition-transform group-hover:-translate-y-0.5"
            />
            <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{round.name}</span>
                <span className="text-xs text-[#706f6c]">Round {round.id}</span>
            </div>
            {round.caption && <p className="text-[13px] leading-relaxed text-[#706f6c]">{round.caption}</p>}
        </Link>
    );
}
