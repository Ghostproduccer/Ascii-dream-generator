import { FONT_URL } from "@/constants";

const FAMILY = "AsciiDreamsGlyphs";
let fontLoad = null;

// Loads the glyph font once. Resolves to a CSS font-family list; falls back
// to the system monospace if the font can't be fetched.
export const loadGlyphFont = () =>
  (fontLoad ??= (async () => {
    try {
      const face = new FontFace(FAMILY, `url(${FONT_URL})`);
      await face.load();
      document.fonts.add(face);
      return `"${FAMILY}", monospace`;
    } catch (e) {
      console.error("Font load error:", e);
      return "monospace";
    }
  })());

// Tile size glyphs are measured at: big enough for stable numbers, cheap.
const MEASURE_PX = 32;
// Shape grid per glyph (matches SUB in shaders.js): GRID x GRID regions.
export const SHAPE_GRID = 4;
const measured = new Map();

/**
 * Ink coverage (0..1, share of the tile covered) of every char of `charSet`,
 * drawn the way the atlas draws them, plus its shape: the coverage of each of
 * SHAPE_GRID x SHAPE_GRID regions, row by row from the top. Cached per charset
 * and font.
 */
export function measureGlyphs(charSet, fontFamily) {
  const key = `${fontFamily}|${charSet}`;
  if (measured.has(key)) return measured.get(key);
  const chars = Array.from(charSet);
  const { canvas } = buildGlyphAtlas(charSet, MEASURE_PX, MEASURE_PX, fontFamily);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const region = MEASURE_PX / SHAPE_GRID;
  const coverages = [];
  const shapes = chars.map((_, i) => {
    const shape = new Float32Array(SHAPE_GRID * SHAPE_GRID);
    for (let y = 0; y < MEASURE_PX; y++) {
      for (let x = 0; x < MEASURE_PX; x++) {
        const alpha = data[(y * canvas.width + i * MEASURE_PX + x) * 4 + 3];
        shape[Math.floor(y / region) * SHAPE_GRID + Math.floor(x / region)] += alpha;
      }
    }
    const perRegion = 255 * region * region;
    for (let k = 0; k < shape.length; k++) shape[k] /= perRegion;
    coverages.push(shape.reduce((a, b) => a + b, 0) / shape.length);
    return shape;
  });
  const result = { chars, coverages, shapes };
  measured.set(key, result);
  return result;
}

/**
 * Draws every char of `charSet` (a string or an array of chars) once, white on transparent, centred in a row
 * of square tiles. `fontPx` relative to `tilePx` matches how the chars sat in
 * their cells before (font size = cell size).
 */
export function buildGlyphAtlas(charSet, tilePx, fontPx, fontFamily) {
  const chars = Array.isArray(charSet) ? charSet : Array.from(charSet);
  const canvas = document.createElement("canvas");
  canvas.width = tilePx * chars.length;
  canvas.height = tilePx;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.font = `${fontPx}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((char, i) => ctx.fillText(char, i * tilePx + tilePx / 2, tilePx / 2));
  return { canvas, count: chars.length };
}
