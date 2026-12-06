import { FONT_URL, INK_COLOR } from "@/constants";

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
const measured = new Map();

/**
 * Ink coverage (0..1, share of the tile covered) of every char of `charSet`,
 * drawn the way the atlas draws them. Cached per charset and font.
 */
export function measureGlyphs(charSet, fontFamily) {
  const key = `${fontFamily}|${charSet}`;
  if (measured.has(key)) return measured.get(key);
  const chars = Array.from(charSet);
  const { canvas } = buildGlyphAtlas(charSet, MEASURE_PX, MEASURE_PX, fontFamily);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const coverages = chars.map((_, i) => {
    let ink = 0;
    for (let y = 0; y < MEASURE_PX; y++) {
      for (let x = i * MEASURE_PX; x < (i + 1) * MEASURE_PX; x++) {
        ink += data[(y * canvas.width + x) * 4 + 3];
      }
    }
    return ink / (255 * MEASURE_PX * MEASURE_PX);
  });
  const result = { chars, coverages };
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
  ctx.fillStyle = INK_COLOR;
  ctx.font = `${fontPx}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((char, i) => ctx.fillText(char, i * tilePx + tilePx / 2, tilePx / 2));
  return { canvas, count: chars.length };
}
