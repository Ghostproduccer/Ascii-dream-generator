import { FONT_URL } from "@/constants";

export const OUTLINE_UNIT = 100;

let fontLoad = null;

const loadFont = () =>
  (fontLoad ??= (async () => {
    const [{ parse }, buffer] = await Promise.all([
      import("opentype.js"),
      fetch(FONT_URL).then((response) => {
        if (!response.ok) throw new Error(`Font download failed (${response.status})`);
        return response.arrayBuffer();
      }),
    ]);
    return parse(buffer);
  })().catch((e) => {
    fontLoad = null;
    throw e;
  }));

// Centred on (0, 0) like the atlas draws them: middle of the advance width,
// and vertically the em box middle (canvas textBaseline "middle").
export async function loadOutlines(chars) {
  const font = await loadFont();
  const scale = OUTLINE_UNIT / font.unitsPerEm;
  const baseline = ((font.ascender + font.descender) / 2) * scale;
  const outlines = new Map();
  for (const char of chars) {
    if (char === " ") continue;
    const glyph = font.charToGlyph(char);
    if (!glyph || glyph.index === 0) continue; // .notdef: not in the font
    const d = glyph
      .getPath(-(glyph.advanceWidth * scale) / 2, baseline, OUTLINE_UNIT)
      .toPathData(2);
    if (d) outlines.set(char, d);
  }
  return outlines;
}
