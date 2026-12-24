// Turn a picture into ASCII art by matching each cell to the glyph whose shape fits best.
// Usage: node scripts/ascii.mjs <image> <font.ttf> <out.txt>
// Needs ImageMagick. Crop to roughly 3:4 and make the background transparent first.
// Bright areas get the most ink, so negate the picture first to fill in hair and beard.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const COLS = 38, ROWS = 25, CELL_W = 10, CELL_H = 20;
const GLYPHS = [...` .'\`,:;-_~^"!|/\\()[]{}<>+=*ijltrcvxnuozskyLJTYCUXZmwqpdbkhao#MW&8%B@$gN`];

const [image, font, out] = process.argv.slice(2);
const magick = (args) => execFileSync('magick', args, { maxBuffer: 1 << 26 });

const glyphs = GLYPHS.map((char) => ({ char, pixels: glyphPixels(char) }));
const mean = (p) => p.reduce((a, b) => a + b, 0) / p.length;
const MAX_INK = Math.max(...glyphs.map((g) => mean(g.pixels)));
const width = COLS * CELL_W, height = ROWS * CELL_H;
const fit = [image, '-resize', `${width}x${height}`, '-background', 'none', '-gravity', 'center', '-extent', `${width}x${height}`];
const tone = magick([...fit, '-alpha', 'off', '-colorspace', 'Gray', '-depth', '8', 'gray:-']);
const alpha = magick([...fit, '-alpha', 'extract', '-depth', '8', 'gray:-']);

const lines = Array.from({ length: ROWS }, (_, row) =>
  Array.from({ length: COLS }, (_, col) => bestGlyph(cell(col, row))).join('').trimEnd());
writeFileSync(out, `${lines.join('\n')}\n`);

function glyphPixels(char) {
  if (char === ' ') return new Float32Array(CELL_W * CELL_H);
  const label = char === '\\' ? '\\\\' : char === '%' ? '%%' : char === '@' ? '\\@' : char;
  const raw = magick(['-size', `${CELL_W}x${CELL_H}`, 'xc:black', '-fill', 'white', '-font', font,
    '-pointsize', '16', '-annotate', '+0+15', label, '-blur', '0x1.2', '-colorspace', 'Gray', '-depth', '8', 'gray:-']);
  return Float32Array.from(raw, (v) => v / 255);
}

function cell(col, row) {
  const pixels = new Float32Array(CELL_W * CELL_H);
  for (let i = 0; i < pixels.length; i++) {
    const x = col * CELL_W + (i % CELL_W), y = row * CELL_H + Math.floor(i / CELL_W);
    const value = tone[y * width + x] / 255;
    pixels[i] = value * (alpha[y * width + x] / 255) * MAX_INK;
  }
  return pixels;
}

function bestGlyph(target) {
  let best = ' ', lowest = Infinity;
  for (const { char, pixels } of glyphs) {
    let error = 0, ink = 0;
    for (let i = 0; i < target.length; i++) { error += (target[i] - pixels[i]) ** 2; ink += target[i] - pixels[i]; }
    const score = error / target.length + 3 * (ink / target.length) ** 2;
    if (score < lowest) { lowest = score; best = char; }
  }
  return best;
}
