# pixels

Strangers paint one picture together, pixel by pixel, in real time. Claude picks what gets painted next.

Built on [Laravel Go](https://laravel.com/go) in its launch week.

![The pixels board: a whale in moonlight waiting to be painted, with the palette docked on the left and the pixel wizard walking along the bottom](docs/screenshot.png)

## How it plays

1. **Pick a nickname.** No sign-up, no email.
2. **Look at the target.** Every round has a picture. Empty squares drift on the board as faint dust in the colour they should be, and the sample in the palette shows the whole thing. Hold it to peek at the finished picture over the board.
3. **Paint.** Choose a colour and a brush, then click or drag across the board. Everyone sees every stroke instantly.
4. **Fix mistakes.** A wrong square pulses until someone paints over it with the right colour. Anyone can fix anyone's square.
5. **Seal the round.** The moment every square matches, the round seals. The finished picture rises as a rolling 3D field of dots, the painters get their credits, and the timelapse replays every stroke.
6. **Claude draws the next one.** Right after a round seals, Claude chooses a new subject (a person, an animal, food, an everyday object), draws it, and the next round starts on its own.

## Features

- **Full-screen dot board** drawn on the GPU with WebGPU via [vgpu](https://vgpu.sh), with a 2D canvas fallback for browsers without WebGPU.
- **Three brushes:** a single pixel, a 3×3 brush, and splash, a paint bucket that fills up to 24 connected squares that should share a colour.
- **Ink tank:** every painter has 50 drops of ink that refill at 2 a second. Each square costs one drop, so painting feels continuous while no single person can paint, or wreck, the whole picture alone. Going over squares that are already your colour is free.
- **Live painting** over websockets with Laravel Reverb: every stroke reaches every open board immediately.
- **A dockable palette:** drag it anywhere, or drop it on the left or right edge to dock it, and the board makes room.
- **The pixel wizard:** a little mascot who runs to wherever someone paints, sprinkles their colour, frowns under a rain cloud when too many squares are wrong, and celebrates as the picture comes together.
- **Gallery** of every finished picture, with captions written by Claude, painter credits, and a timelapse replay.
- **Share to X** straight from a finished picture.

## How it works

**Painting.** A stroke is sent as a small batch of brush positions. The Go handler works out exactly which squares the brush covers (the server is the source of truth for brushes and ink), saves them with one upsert (one row per square in `pixels`), logs every paint in `placements` for the timelapse, then broadcasts a `PixelsPainted` event to the round's public channel.

**Sealing.** After each paint the handler checks whether every square matches the target. The request that flips the round from `active` to `sealed` wins, even if two final paints race. It broadcasts `RoundSealed` and queues two jobs: `WriteCaption` and `DrawNextRound`.

**Claude draws, plain code paints.** Claude is asked for a simple 48×30 SVG using only the 16-colour palette. The `art` package renders that SVG at 4× resolution and gives each square the palette colour most of its samples landed on, so the result is always a valid board. Pictures that come out too flat (under 4 colours, or one colour over 70%) are rejected and redrawn.

**Targets as text.** A round's picture is stored as a 1,440-character string: one hex character (`0`–`f`) per square, row by row.

## Built with

- [Laravel Go](https://laravel.com/go): routing, models, validation, sessions, queues, broadcasting, Inertia
- [Laravel Reverb](https://reverb.laravel.com) and Laravel Echo for websockets
- React with Inertia, Tailwind CSS
- [vgpu](https://vgpu.sh) and WGSL shaders for the board and the terrain
- Claude, through the Anthropic API, to choose and draw pictures and write captions
- SQLite locally

## Run it locally

Requirements: Go 1.27+, Node 22+, and the [Laravel CLI](https://laravel.com/go/docs/installation).

```bash
git clone https://github.com/thomsontochi/pixels.git
cd pixels
cp .env.example .env
laravel key:generate
go mod download
npm install
laravel migrate
laravel db:seed
laravel dev
```

Open http://127.0.0.1:8000. `laravel dev` runs the web server, the queue worker, Reverb and Vite together.

Add your Anthropic API key to `.env` so Claude can draw new rounds and write captions:

```env
ANTHROPIC_API_KEY=your-key
ANTHROPIC_MODEL=claude-sonnet-5-5
```

Without a key, painting still works. Rounds just won't get captions or a next picture.

### Useful commands

```bash
laravel rounds:draft a whale under a full moon   # have Claude draw your prompt, preview it, and start it
laravel rounds:draft                             # let Claude choose
go test ./...                                    # run the test suite
```

## Project structure

```
art/                 Claude drawing, SVG rasterizer, the palette
commands/            rounds:draft
events/              PixelsPainted, RoundSealed, RoundStarted
handlers/board/      the painting page
handlers/painters/   joining with a nickname
handlers/pixels/     painting, brushes, the ink tank, sealing
handlers/rounds/     finished pictures and the gallery
jobs/                WriteCaption, DrawNextRound
models/              Round, Pixel, Placement
resources/js/canvas/ WebGPU board and terrain renderers, brushes, palette
resources/js/pages/  Board, Rounds/Show, Rounds/Index
```

## License

MIT
