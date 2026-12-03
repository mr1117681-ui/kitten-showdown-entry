// Cutest Kitten Picture Showdown — entry program.
//
// Draws one AI-generated kitten picture, procedurally, with no photo and no
// network: a tiny orange tabby kitten named Milo peeking out of a giant teal
// teacup, paws draped over the rim, steam curling into a little heart.
// Writes a single 1024x1024 PNG to MAKEFUN_OUTPUT_DIR (or /output).
//
// Pure Node 22, zero dependencies: the PNG encoder below uses node:zlib.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
type RGBA = [number, number, number, number]; // r, g, b, alpha 0..255

const CREAM: RGBA = [253, 238, 211, 255];
const PEACH_EDGE: RGBA = [246, 207, 158, 255];
const FUR: RGBA = [245, 165, 74, 255];
const FUR_LIGHT: RGBA = [251, 199, 126, 255];
const FUR_DARK: RGBA = [217, 127, 43, 255];
const CHEST: RGBA = [253, 235, 210, 255];
const PINK: RGBA = [244, 154, 168, 255];
const NOSE: RGBA = [232, 126, 141, 255];
const TEAL: RGBA = [127, 184, 168, 255];
const TEAL_DARK: RGBA = [94, 156, 138, 255];
const TEAL_LIGHT: RGBA = [143, 196, 178, 255];
const EYE_OUTER: RGBA = [185, 106, 27, 255];
const EYE_MID: RGBA = [232, 169, 60, 255];
const PUPIL: RGBA = [36, 20, 8, 255];
const BROWN: RGBA = [122, 74, 32, 255];
const WHITE: RGBA = [255, 255, 255, 255];
const STEAM: RGBA = [255, 255, 255, 150];
const BLUSH: RGBA = [244, 154, 168, 110];

// ---------------------------------------------------------------- canvas
class Canvas {
  readonly w = W;
  readonly h = H;
  readonly buf = new Uint8ClampedArray(W * H * 4);

  // Source-over blend of one pixel.
  set(x: number, y: number, c: RGBA): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
    const i = (yi * W + xi) * 4;
    const a = c[3] / 255;
    if (a >= 1) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
      this.buf[i + 3] = 255;
      return;
    }
    const ia = 1 - a;
    this.buf[i] = Math.round(c[0] * a + this.buf[i] * ia);
    this.buf[i + 1] = Math.round(c[1] * a + this.buf[i + 1] * ia);
    this.buf[i + 2] = Math.round(c[2] * a + this.buf[i + 2] * ia);
    this.buf[i + 3] = 255;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(W - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(H - 1, Math.ceil(cy + ry));
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / ry;
      const dx = Math.sqrt(Math.max(0, 1 - dy * dy)) * rx;
      for (let x = Math.ceil(cx - dx); x <= Math.floor(cx + dx); x++) {
        this.set(x, y, c);
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: RGBA): void {
    this.ellipse(cx, cy, r, r, c);
  }

  rect(x: number, y: number, w: number, h: number, c: RGBA): void {
    const x0 = Math.max(0, Math.floor(x));
    const x1 = Math.min(W - 1, Math.ceil(x + w));
    const y0 = Math.max(0, Math.floor(y));
    const y1 = Math.min(H - 1, Math.ceil(y + h));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) this.set(xx, yy, c);
    }
  }

  // Even-odd scanline polygon fill.
  poly(pts: Array<[number, number]>, c: RGBA): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) {
          this.set(x, y, c);
        }
      }
    }
  }

  roundRect(x: number, y: number, w: number, h: number, r: number, c: RGBA): void {
    this.rect(x + r, y, w - 2 * r, h, c);
    this.rect(x, y + r, w, h - 2 * r, c);
    this.circle(x + r, y + r, r, c);
    this.circle(x + w - r, y + r, r, c);
    this.circle(x + r, y + h - r, r, c);
    this.circle(x + w - r, y + h - r, r, c);
  }

  thickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: RGBA): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (w / 2);
    const ny = (dx / len) * (w / 2);
    this.poly(
      [
        [x0 + nx, y0 + ny],
        [x1 + nx, y1 + ny],
        [x1 - nx, y1 - ny],
        [x0 - nx, y0 - ny],
      ],
      c,
    );
    this.circle(x0, y0, w / 2, c);
    this.circle(x1, y1, w / 2, c);
  }

  // Cubic bezier stroke, sampled densely.
  bezier(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], w: number, c: RGBA): void {
    let prev: [number, number] | null = null;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const u = 1 - t;
      const x =
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
      const y =
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
      if (prev) this.thickLine(prev[0], prev[1], x, y, w, c);
      prev = [x, y];
    }
  }

  // Arc stroke from a0 to a1 radians.
  arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGBA): void {
    let prev: [number, number] | null = null;
    for (let a = a0; a <= a1 + 0.001; a += 0.08) {
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (prev) this.thickLine(prev[0], prev[1], x, y, w, c);
      prev = [x, y];
    }
  }

  heart(cx: number, cy: number, s: number, c: RGBA): void {
    this.circle(cx - s * 0.32, cy - s * 0.18, s * 0.38, c);
    this.circle(cx + s * 0.32, cy - s * 0.18, s * 0.38, c);
    this.poly(
      [
        [cx - s * 0.66, cy - s * 0.05],
        [cx + s * 0.66, cy - s * 0.05],
        [cx, cy + s * 0.72],
      ],
      c,
    );
  }

  sparkle(cx: number, cy: number, s: number, c: RGBA): void {
    this.poly(
      [
        [cx, cy - s],
        [cx + s * 0.22, cy - s * 0.22],
        [cx + s, cy],
        [cx + s * 0.22, cy + s * 0.22],
        [cx, cy + s],
        [cx - s * 0.22, cy + s * 0.22],
        [cx - s, cy],
        [cx - s * 0.22, cy - s * 0.22],
      ],
      c,
    );
  }

  // Soft fake-blur shadow: stacked ellipses, fading outward.
  softShadow(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
    for (let k = 6; k >= 1; k--) {
      const f = k / 6;
      this.ellipse(cx, cy, rx * (0.7 + 0.3 * f), ry * (0.7 + 0.3 * f), [
        c[0],
        c[1],
        c[2],
        Math.round(c[3] * 0.16 * f),
      ]);
    }
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// ---------------------------------------------------------------- background
function drawBackground(cv: Canvas): void {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - 512) / 720;
      const dy = (y - 470) / 720;
      const d = Math.sqrt(dx * dx + dy * dy);
      const t = smooth(d * 1.15);
      let r = lerp(CREAM[0], PEACH_EDGE[0], t);
      let g = lerp(CREAM[1], PEACH_EDGE[1], t);
      let b = lerp(CREAM[2], PEACH_EDGE[2], t);
      // Gentle vignette at the very edge.
      const v = 1 - 0.18 * smooth((d - 0.75) / 0.45);
      r *= v;
      g *= v;
      b *= v;
      const i = (y * W + x) * 4;
      cv.buf[i] = r;
      cv.buf[i + 1] = g;
      cv.buf[i + 2] = b;
      cv.buf[i + 3] = 255;
    }
  }
  // Warm glow behind the kitten.
  cv.softShadow(512, 470, 360, 360, [255, 244, 214, 255]);
  cv.ellipse(512, 470, 330, 330, [255, 246, 224, 120]);
}

// ---------------------------------------------------------------- the teacup
function drawCup(cv: Canvas): void {
  // Ground shadow.
  cv.softShadow(512, 905, 330, 42, [120, 70, 30, 255]);

  // Saucer.
  cv.ellipse(512, 878, 335, 52, [232, 201, 160, 255]);
  cv.ellipse(512, 872, 320, 46, [251, 235, 210, 255]);
  cv.ellipse(512, 868, 300, 40, [253, 240, 218, 255]);

  // Handle (drawn first so the cup body covers its join).
  cv.arc(748, 724, 64, -1.25, 1.25, 34, TEAL_DARK);
  cv.arc(748, 724, 64, -1.25, 1.25, 20, TEAL);

  // Cup body: wide at the rim, narrower at the base, rounded bottom.
  cv.poly(
    [
      [228, 596],
      [796, 596],
      [742, 838],
      [282, 838],
    ],
    TEAL,
  );
  cv.ellipse(512, 838, 230, 46, TEAL);
  cv.rect(282, 800, 460, 38, TEAL);
  // Cup foot.
  cv.ellipse(512, 852, 150, 22, TEAL_DARK);

  // Rim: pale band with a dark opening the kitten sits in.
  cv.ellipse(512, 598, 288, 44, TEAL_LIGHT);
  cv.ellipse(512, 598, 262, 34, [70, 122, 106, 255]);

  // Cup highlight and tiny hearts on the cup.
  cv.ellipse(300, 700, 34, 74, [255, 255, 255, 70]);
  cv.heart(512, 730, 34, [255, 246, 224, 220]);
  cv.heart(400, 780, 20, [255, 246, 224, 160]);
  cv.heart(624, 780, 20, [255, 246, 224, 160]);

  // Biscuit leaning on the saucer, right side.
  cv.roundRect(688, 818, 96, 58, 16, [217, 160, 91, 255]);
  cv.circle(716, 838, 7, [122, 74, 32, 255]);
  cv.circle(748, 852, 7, [122, 74, 32, 255]);
  cv.circle(762, 832, 6, [122, 74, 32, 255]);
}

// ---------------------------------------------------------------- the kitten
function drawKitten(cv: Canvas): void {
  // Ears (behind the head).
  cv.poly([[368, 330], [398, 208], [452, 302]], FUR);
  cv.poly([[656, 330], [626, 208], [572, 302]], FUR);
  cv.poly([[388, 308], [404, 238], [432, 296]], PINK);
  cv.poly([[636, 308], [620, 238], [592, 296]], PINK);

  // Head.
  cv.ellipse(512, 432, 188, 168, FUR);
  // Lighter muzzle and cheeks.
  cv.ellipse(512, 500, 118, 74, FUR_LIGHT);
  cv.ellipse(402, 470, 52, 44, FUR_LIGHT);
  cv.ellipse(622, 470, 52, 44, FUR_LIGHT);
  // Blush.
  cv.ellipse(398, 492, 30, 20, BLUSH);
  cv.ellipse(626, 492, 30, 20, BLUSH);

  // Forehead stripes.
  cv.thickLine(478, 292, 470, 330, 10, FUR_DARK);
  cv.thickLine(512, 284, 512, 326, 10, FUR_DARK);
  cv.thickLine(546, 292, 554, 330, 10, FUR_DARK);
  // Cheek stripes.
  cv.thickLine(348, 420, 372, 436, 8, FUR_DARK);
  cv.thickLine(352, 452, 374, 460, 8, FUR_DARK);
  cv.thickLine(676, 420, 652, 436, 8, FUR_DARK);
  cv.thickLine(672, 452, 650, 460, 8, FUR_DARK);

  // Chest fluff peeking above the rim.
  cv.circle(452, 566, 52, CHEST);
  cv.circle(512, 578, 58, CHEST);
  cv.circle(572, 566, 52, CHEST);

  drawEye(cv, 446, 432);
  drawEye(cv, 578, 432);

  // Nose and mouth.
  cv.poly([[490, 498], [534, 498], [512, 526]], NOSE);
  cv.circle(500, 502, 5, [255, 255, 255, 120]);
  cv.bezier([512, 526], [508, 540], [496, 546], [482, 542], 5, BROWN);
  cv.bezier([512, 526], [516, 540], [528, 546], [542, 542], 5, BROWN);

  // Whiskers.
  const whisker: RGBA = [253, 235, 210, 200];
  cv.bezier([400, 478], [352, 462], [308, 452], [262, 448], 3, whisker);
  cv.bezier([404, 496], [352, 496], [304, 500], [258, 508], 3, whisker);
  cv.bezier([408, 514], [360, 528], [316, 540], [272, 552], 3, whisker);
  cv.bezier([624, 478], [672, 462], [716, 452], [762, 448], 3, whisker);
  cv.bezier([620, 496], [672, 496], [720, 500], [766, 508], 3, whisker);
  cv.bezier([616, 514], [664, 528], [708, 540], [752, 552], 3, whisker);

  // Paws draped over the rim.
  cv.ellipse(398, 606, 58, 40, CHEST);
  cv.ellipse(626, 606, 58, 40, CHEST);
  cv.ellipse(398, 606, 58, 40, [251, 199, 126, 60]);
  cv.ellipse(626, 606, 58, 40, [251, 199, 126, 60]);
  cv.thickLine(382, 588, 380, 622, 4, [217, 127, 43, 160]);
  cv.thickLine(414, 588, 414, 624, 4, [217, 127, 43, 160]);
  cv.thickLine(610, 588, 610, 624, 4, [217, 127, 43, 160]);
  cv.thickLine(642, 588, 644, 622, 4, [217, 127, 43, 160]);
}

function drawEye(cv: Canvas, cx: number, cy: number): void {
  // Dark outline, amber iris, tall pupil, two highlights: huge and melting.
  cv.ellipse(cx, cy, 46, 56, [90, 52, 18, 255]);
  cv.ellipse(cx, cy, 42, 52, EYE_OUTER);
  cv.ellipse(cx, cy + 2, 34, 44, EYE_MID);
  cv.ellipse(cx, cy + 10, 22, 28, [244, 196, 110, 255]);
  cv.ellipse(cx, cy, 14, 34, PUPIL);
  cv.circle(cx - 15, cy - 20, 11, WHITE);
  cv.circle(cx + 12, cy + 18, 5, [255, 255, 255, 220]);
}

// ---------------------------------------------------------------- steam & air
function drawSteam(cv: Canvas): void {
  // Two curls rising from the cup, the left one ending in a small heart.
  cv.bezier([296, 590], [246, 520], [330, 470], [282, 400], 11, STEAM);
  cv.bezier([728, 590], [778, 520], [694, 470], [742, 400], 11, STEAM);
  cv.heart(282, 362, 26, [244, 154, 168, 230]);
  cv.heart(742, 362, 22, [244, 154, 168, 200]);
  // Floating hearts and sparkles around the scene.
  cv.heart(168, 176, 30, [244, 154, 168, 220]);
  cv.heart(872, 210, 24, [244, 154, 168, 200]);
  cv.heart(150, 560, 20, [244, 154, 168, 170]);
  cv.sparkle(880, 470, 18, [255, 255, 255, 220]);
  cv.sparkle(140, 330, 14, [255, 255, 255, 200]);
  cv.sparkle(850, 640, 14, [255, 255, 255, 190]);
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePng(cv: Canvas): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    Buffer.from(cv.buf.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function main(): void {
  const cv = new Canvas();
  drawBackground(cv);
  drawCup(cv);
  drawKitten(cv);
  drawSteam(cv);
  const png = encodePng(cv);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();
