// The finished picture as a rolling field of dots, seen from low over the ground,
// like the Laravel welcome page. Brighter colours sit higher.

struct Params {
  resolution: vec2f,
  time: f32,
  intro: f32,
  reveal: f32,
  pixelRatio: f32,
  columns: f32,
  rows: f32,
  gridU: f32,
  gridV: f32,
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

const CAMERA_Y = 4.2;
const WIDTH = 22.0;
const NEAR = 4.0;
const DEPTH = 16.0;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) color: vec3f,
  @location(2) alpha: f32,
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.3, 0.59, 0.11));
}

@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let corner = quad[vertex];

  let gridU = u32(params.gridU);
  let u = f32(instance % gridU) / (params.gridU - 1.0);
  let v = f32(instance / gridU) / (params.gridV - 1.0);
  let square = u32(min(v * params.rows, params.rows - 1.0)) * u32(params.columns) + u32(min(u * params.columns, params.columns - 1.0));
  let data = readSquare(square);
  let painted = data.current >= 0.0;
  var colorIndex = data.goal;
  if (painted) {
    colorIndex = u32(data.current);
  }
  let color = palette.colors[colorIndex].rgb;
  let lum = luminance(color);

  let t = params.time;
  let z = NEAR + (1.0 - v) * DEPTH;
  let x = (u - 0.5) * WIDTH + sin(t * 0.15) * 1.2;
  let swell = sin(x * 0.35 + t * 0.8) * cos(z * 0.3 - t * 0.6) * 0.35;
  var y = (swell + lum * 0.9) * params.intro;
  if (!painted) {
    y = swell * params.intro * 0.3;
  }

  let focal = params.resolution.y * 0.95;
  let horizon = params.resolution.y * 0.30;
  let screen = vec2f(params.resolution.x * 0.5 + x * focal / z, horizon + (CAMERA_Y - y) * focal / z);
  let size = clamp(13.0 / z, 1.0, 3.4) * params.pixelRatio * 0.5;
  let fade = (1.0 - max(0.0, (z - NEAR - DEPTH * 0.55) / (DEPTH * 0.5))) * params.intro;

  var out: VertexOut;
  let pixel = screen + corner * size;
  out.position = vec4f(pixel.x / params.resolution.x * 2.0 - 1.0, 1.0 - pixel.y / params.resolution.y * 2.0, 0.0, 1.0);
  out.local = corner;
  out.color = color;
  out.alpha = fade * (0.55 + lum * 0.45);
  if (!painted) {
    out.alpha = out.alpha * 0.18;
  }
  // Rows nearer than the reveal line haven't risen yet.
  if (1.0 - v > params.reveal * 1.05) {
    out.position = vec4f(2.0, 2.0, 0.0, 1.0);
  }
  return out;
}

@fragment fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let alpha = (1.0 - smoothstep(0.55, 1.0, length(in.local))) * in.alpha;
  return vec4f(in.color * alpha, alpha);
}
