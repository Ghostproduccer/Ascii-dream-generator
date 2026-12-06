import { FONT_URL, INK_COLOR } from "@/constants";

const FAMILY = "AsciiDreamsGlyphs";
export const FALLBACK_FONT = "monospace";
let fontLoad = null;

// Resolves to a CSS font-family list, falling back to the system monospace.
export const loadGlyphFont = () =>
  (fontLoad ??= (async () => {
    try {
      const face = new FontFace(FAMILY, `url(${FONT_URL})`);
      await face.load();
      document.fonts.add(face);
      return `"${FAMILY}", monospace`;
    } catch (e) {
      console.error("Font load error:", e);
      return FALLBACK_FONT;
    }
  })());

const MEASURE_PX = 32;
const measured = new Map();

// Ink coverage (0..1 of the tile) of every char, drawn the way the atlas draws them.
export function measureGlyphs(charSet, fontFamily) {
  const key = `${fontFamily}|${charSet}`;
  if (measured.has(key)) return measured.get(key);
  const chars = Array.from(charSet);
  const canvas = buildGlyphAtlas(chars, MEASURE_PX, MEASURE_PX, fontFamily);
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

// A row of square tiles, one centred white char each, on transparent.
export function buildGlyphAtlas(chars, tilePx, fontPx, fontFamily) {
  const canvas = document.createElement("canvas");
  canvas.width = tilePx * chars.length;
  canvas.height = tilePx;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = INK_COLOR;
  ctx.font = `${fontPx}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((char, i) => ctx.fillText(char, i * tilePx + tilePx / 2, tilePx / 2));
  return canvas;
}
