import { type Ref, useEffect, useImperativeHandle, useRef } from 'react';

export interface WizardHandle {
    /** Sends the wizard to where someone just painted, sprinkling their colour. */
    cheer(x: number, color: string, squares: number): void;
}

export interface Progress {
    painted: number;
    wrong: number;
    matched: number;
    total: number;
}

type Mood = 'idle' | 'happy' | 'sad' | 'party';

// 12x12 sprite: P hat, S hat star, F face, E eyes, R robe, W wand, G wand tip.
const SPRITE = [
    '....PS......',
    '...PPPP.....',
    '..PPPPPP....',
    '.PPPPPPPP...',
    'PPPPPPPPPP..',
    '..FFFFFF....',
    '..FEFFEF....',
    '..FFFFFF....',
    '.RRRRRRRR.G.',
    'RRRRRRRRRRW.',
    '.RRRRRRRR.W.',
    '..R..R....W.',
];
const COLORS: Record<string, string> = {
    P: '#5d275d',
    S: '#ffcd75',
    F: '#f2c79b',
    E: '#1a1c2c',
    R: '#3b5dc9',
    G: '#ffcd75',
    W: '#8a5a33',
};
const SCALE = 3;
const HEIGHT = 110;

function moodOf({ painted, wrong, matched, total }: Progress): { mood: Mood; text: string } {
    if (wrong >= 8 || (painted > 10 && wrong / painted > 0.15)) {
        return { mood: 'sad', text: `Oh no… ${wrong} squares are the wrong colour` };
    }
    const pct = matched / total;
    if (pct >= 1) return { mood: 'party', text: 'We did it!!' };
    if (pct >= 0.85) return { mood: 'party', text: `Almost there! ${Math.floor(pct * 100)}%` };
    if (painted === 0) return { mood: 'idle', text: 'Pick a colour and paint the dots!' };
    return { mood: 'happy', text: pct >= 0.5 ? 'Over halfway, keep going!' : 'Looking good, keep going!' };
}

interface Spark {
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: string;
    life: number;
}

/** A little pixel wizard who walks along the bottom of the board and reacts to the crowd. */
export default function Wizard({
    progress,
    groundY,
    range,
    ref,
}: {
    progress: Progress;
    groundY: number;
    /** Left and right edges of the board, in page pixels: he walks between them. */
    range: [number, number];
    ref?: Ref<WizardHandle>;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const state = useRef({ x: 120, target: 120, dir: 1, sparks: [] as Spark[], lastMove: 0 });
    const mood = useRef(moodOf(progress));
    mood.current = moodOf(progress);
    const bounds = useRef(range);
    bounds.current = range;

    useImperativeHandle(ref, () => ({
        cheer(x, color, squares) {
            const s = state.current;
            s.target = x;
            s.lastMove = performance.now();
            for (let i = 0; i < Math.min(24, squares * 4); i++) {
                s.sparks.push({ x: s.x, y: HEIGHT - 40, vx: (Math.random() - 0.5) * 3, vy: -2 - Math.random() * 3, color, life: 1 });
            }
        },
    }));

    useEffect(() => {
        const el = canvas.current!;
        const ctx = el.getContext('2d');
        if (!ctx) return;
        let raf = 0;

        const frame = (now: number) => {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const w = el.clientWidth;
            if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
            if (el.height !== HEIGHT * dpr) el.height = HEIGHT * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, HEIGHT);

            const s = state.current;
            const t = now / 1000;
            const { mood: m, text } = mood.current;

            // Wander along the board when nobody has painted for a while.
            const [left, right] = bounds.current;
            if (now - s.lastMove > 6000) {
                s.target = left + 30 + Math.random() * Math.max(0, right - left - 60);
                s.lastMove = now;
            }
            s.target = Math.min(Math.max(s.target, left + 20), Math.max(left + 20, right - 20));
            const d = s.target - s.x;
            if (Math.abs(d) > 1) {
                s.x += Math.sign(d) * Math.min(Math.abs(d), m === 'sad' ? 1 : 2.4);
                s.dir = Math.sign(d);
            }

            drawWizard(ctx, s.x, HEIGHT - 6, s.dir, m, t);
            drawBubble(ctx, s.x, HEIGHT - 6, w, text);

            s.sparks = s.sparks.filter((p) => p.life > 0);
            for (const p of s.sparks) {
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.15;
                p.life -= 0.02;
                ctx.globalAlpha = Math.max(0, p.life);
                ctx.fillStyle = p.color;
                ctx.fillRect(p.x, p.y, 3, 3);
            }
            ctx.globalAlpha = 1;
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, []);

    return (
        <canvas
            ref={canvas}
            aria-hidden
            className="pointer-events-none absolute left-0 w-full"
            style={{ top: groundY - HEIGHT, height: HEIGHT }}
        />
    );
}

function drawWizard(ctx: CanvasRenderingContext2D, x: number, ground: number, dir: number, mood: Mood, t: number) {
    const bob = mood === 'party' ? -Math.abs(Math.sin(t * 8)) * 8 : Math.sin(t * 6) * 1.5;
    const ox = x - 18;
    const oy = ground - 36 + bob;
    SPRITE.forEach((row, j) =>
        [...row].forEach((ch, i) => {
            if (ch === '.') return;
            ctx.fillStyle = mood === 'party' && ch === 'S' ? ['#ffcd75', '#73eff7', '#a7f070'][Math.floor(t * 6) % 3] : COLORS[ch];
            ctx.fillRect(ox + (dir < 0 ? 11 - i : i) * SCALE, oy + j * SCALE, SCALE, SCALE);
        }),
    );

    // Mouth: a smile, or a frown with a tear and a little rain cloud.
    ctx.fillStyle = '#1a1c2c';
    const mx = ox + (dir < 0 ? 3 : 4) * SCALE;
    const my = oy + 7 * SCALE;
    if (mood === 'sad') {
        ctx.fillRect(mx, my + 2, SCALE * 3, 1.5);
        ctx.fillRect(mx - 1, my + 3, 1.5, 2);
        ctx.fillRect(mx + SCALE * 3, my + 3, 1.5, 2);
        ctx.fillStyle = '#94b0c2';
        for (const dx of [0, 8, 16, 24]) {
            ctx.beginPath();
            ctx.arc(ox + 6 + dx, oy - 14, 7, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = '#41a6f6';
        for (let i = 0; i < 4; i++) ctx.fillRect(ox + 6 + i * 8, oy - 6 + ((t * 40 + i * 7) % 14), 1.5, 4);
    } else {
        ctx.fillRect(mx, my + 3, SCALE * 3, 1.5);
        ctx.fillRect(mx - 1, my + 1.5, 1.5, 2);
        ctx.fillRect(mx + SCALE * 3, my + 1.5, 1.5, 2);
    }

    if (mood === 'party') {
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = ['#ffcd75', '#73eff7', '#a7f070', '#ef7d57'][i % 4];
            const a = t * 3 + i;
            ctx.fillRect(x + Math.cos(a) * 30, oy + 10 + Math.sin(a) * 18, 3, 3);
        }
    }
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, ground: number, width: number, text: string) {
    ctx.font = '12px "Instrument Sans", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 16;
    const bx = Math.min(width - w - 4, Math.max(4, x + 22));
    const by = ground - 74;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = '#e3e3e0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1b1b18';
    ctx.fillText(text, bx + 8, by + 16);
}
