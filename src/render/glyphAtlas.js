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

/**
 * Draws every char of `charSet` once, white on transparent, centred in a row
 * of square tiles. `fontPx` relative to `tilePx` matches how the chars sat in
 * their cells before (font size = cell size).
 */
export function buildGlyphAtlas(charSet, tilePx, fontPx, fontFamily) {
  const chars = Array.from(charSet);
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
