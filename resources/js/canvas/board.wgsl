// The painting board: every square is a 5x5 cluster of dots. Empty squares drift
// as faint dust in their target colour; painted squares fly together and set solid.

struct Params {
  resolution: vec2f,
  origin: vec2f,
  cell: f32,
  time: f32,
  columns: f32,
  rows: f32,
  peek: f32,
  pixelRatio: f32,
}

struct Palette {
  colors: array<vec4f, 16>,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<uniform> palette: Palette;
// Two squares per vec4, each as (code, painted at), where code = target * 32 + current + 1
// and current is -1 for an empty square. A uniform (not a storage buffer) works on GPUs that
// can't read storage in vertex shaders, and packing two per vec4 keeps it under 16 KB.
struct Cells {
  data: array<vec4f, 720>,
}

struct Square {
  goal: u32,
  current: f32,
  born: f32,
}

fn readSquare(index: u32) -> Square {
  let pair = cells.data[index / 2u];
  var packed = pair.xy;
  if (index % 2u == 1u) {
    packed = pair.zw;
  }
  let code = u32(packed.x + 0.5);
  return Square(code / 32u, f32(code % 32u) - 1.0, packed.y);
}

@group(0) @binding(2) var<uniform> cells: Cells;

const DOTS: u32 = 5u;

fn hash(n: f32) -> f32 {
  return fract(sin(n) * 43758.5453);
}

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  @location(1) alpha: f32,
}

@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let corner = quad[vertex];

  let square = instance / (DOTS * DOTS);
  let slot = instance % (DOTS * DOTS);
  let columns = u32(params.columns);
  let cellPos = vec2f(f32(square % columns), f32(square / columns));
  let slotPos = vec2f(f32(slot % DOTS), f32(slot / DOTS));

  let data = readSquare(square);
  let goal = data.goal;
  let current = data.current;
  let peek = params.peek > 0.5;
  let painted = peek || current >= 0.0;
  var colorIndex = goal;
  if (!peek && current >= 0.0) {
    colorIndex = u32(current);
  }
  let wrong = !peek && current >= 0.0 && u32(current) != goal;

  let gap = params.cell / f32(DOTS);
  let home = params.origin + cellPos * params.cell + (slotPos + 0.5) * gap;
  let t = params.time;
  let seed = f32(instance);
  let angle = hash(seed * 12.9898) * 6.2831;
  let phase = hash(seed * 78.233) * 100.0;
  let wave = sin((home.x + home.y * 0.6) * 0.004 / params.pixelRatio - t * 0.9) * 2.2 * params.pixelRatio;

  var position = home;
  var radius = gap * 0.17;
  var alpha = 0.5;
  if (painted) {
    var age = 1.0;
    if (!peek) {
      age = clamp((t - data.born) / 0.65, 0.0, 1.0);
    }
    let ease = 1.0 - pow(1.0 - age, 3.0);
    let fly = (1.0 - ease) * params.cell * 2.4;
    position = home + vec2f(cos(angle), sin(angle)) * fly + vec2f(0.0, wave * 0.4);
    radius = gap * 0.34;
    alpha = 1.0;
    if (wrong) {
      alpha = 0.45 + 0.55 * abs(sin(t * 5.0));
    }
  } else {
    position = home + vec2f(sin(t * 0.7 + phase), cos(t * 0.6 + phase)) * gap * 0.45 + vec2f(0.0, wave);
  }
  radius = max(radius, 0.75 * params.pixelRatio);

  let pixel = position + corner * radius;
  var out: VertexOut;
  out.position = vec4f(pixel.x / params.resolution.x * 2.0 - 1.0, 1.0 - pixel.y / params.resolution.y * 2.0, 0.0, 1.0);
  out.color = palette.colors[colorIndex].rgb;
  out.alpha = alpha;
  return out;
}

@fragment fn fs_main(in: VertexOut) -> @location(0) vec4f {
  return vec4f(in.color * in.alpha, in.alpha);
}
