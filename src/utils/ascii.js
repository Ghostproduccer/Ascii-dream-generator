import { INK_COLOR } from "@/constants";
import { EMPTY_CELL } from "@/render/asciiRenderer";
import { SCALE_MIN } from "@/render/shaders";

const XML_ENTITIES = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  "'": "&apos;",
  '"': "&quot;",
};

export const escapeXML = (str) => str.replace(/[<>&'"]/g, (char) => XML_ENTITIES[char]);

export const computeGrid = (width, height, charSize) => {
  const cols = Math.max(1, Math.floor(width / charSize));
  const rows = Math.max(1, Math.floor(height / charSize));
  return { cols, rows, tileW: width / cols, tileH: height / rows };
};

// Stretched over the whole W x H area, or fitted whole and centred.
export const fitRect = (w, h, W, H, stretch) => {
  if (stretch || !w || !h) return { x: 0, y: 0, width: W, height: H };
  const scale = Math.min(W / w, H / h);
  const width = w * scale;
  const height = h * scale;
  return { x: (W - width) / 2, y: (H - height) / 2, width, height };
};

const hex = (v) => Math.round(v).toString(16).padStart(2, "0");

// Text lines and per-cell SVG style from the renderer's readCells(), matching
// how the glyph shaders size and colour each cell.
export function cellsToGrid({ cols, rows, indices, inks, colors }, glyphs, { scale, color }) {
  const lines = [];
  for (let row = 0; row < rows; row++) {
    let line = "";
    for (let col = 0; col < cols; col++) {
      const index = indices[row * cols + col];
      line += index === EMPTY_CELL ? " " : (glyphs[index] ?? " ");
    }
    lines.push(line);
  }
  const cellStyle = (row, col) => {
    const i = row * cols + col;
    const style = {};
    if (scale) style.scale = SCALE_MIN + (1 - SCALE_MIN) * Math.sqrt(inks[i] / 255);
    if (color) {
      const rgb = colors.subarray(i * 3, i * 3 + 3);
      const peak = Math.max(...rgb);
      if (peak > 0) style.fill = `#${Array.from(rgb, (v) => hex((v / peak) * 255)).join("")}`;
    }
    return style;
  };
  return { lines, cellStyle };
}

const num = (v) => String(Math.round(v * 100) / 100);

// outlines: char -> path data centred on (0, 0) at font size `unit`; chars
// without one (not in the font) fall back to <text>.
// tile: chars drawn in `ink` on a `color` block filling their cell.
export const buildSvg = ({
  lines,
  width,
  height,
  charSize,
  tileW,
  tileH,
  outlines = new Map(),
  unit = 100,
  order = [],
  background = null,
  accent,
  tile,
  cellStyle,
}) => {
  const plain = (char) => !accent?.chars.has(char) && !tile?.chars.has(char);
  const ids = new Map(order.map((char, i) => [char, `g${i}`]));
  const glyphId = (char) => {
    if (!ids.has(char)) ids.set(char, `u${char.codePointAt(0).toString(16)}`);
    return ids.get(char);
  };

  const cells = new Map();
  const blocks = [];
  lines.forEach((line, row) => {
    Array.from(line).forEach((char, col) => {
      if (char === " ") return;
      const x = num(col * tileW + tileW / 2);
      const y = num(row * tileH + tileH / 2);
      const style = cellStyle?.(row, col) ?? {};
      const fill = plain(char) && style.fill ? ` fill="${style.fill}"` : "";
      const scale = style.scale !== undefined && style.scale < 1 ? style.scale : 1;
      if (tile?.chars.has(char)) {
        const w = tileW * scale;
        const h = tileH * scale;
        const left = col * tileW + (tileW - w) / 2;
        const top = row * tileH + (tileH - h) / 2;
        blocks.push(
          `<rect x="${num(left)}" y="${num(top)}" width="${num(w)}" height="${num(h)}"/>`,
        );
      }
      if (!cells.has(char)) cells.set(char, []);
      cells
        .get(char)
        .push(
          outlines.has(char)
            ? `<use xlink:href="#${glyphId(char)}" transform="translate(${x} ${y}) scale(${num((charSize / unit) * scale)})"${fill}/>`
            : `<text x="${x}" y="${y}"${fill}${scale < 1 ? ` font-size="${num(charSize * scale)}"` : ""}>${escapeXML(char)}</text>`,
        );
    });
  });

  const ordered = new Set(order);
  const chars = [
    ...order.filter((c) => cells.has(c)),
    ...[...cells.keys()].filter((c) => !ordered.has(c)),
  ];
  const defs = chars
    .filter((char) => outlines.has(char))
    .map((char) => `<path id="${glyphId(char)}" d="${outlines.get(char)}"/>`);

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (defs.length) parts.push("<defs>", ...defs, "</defs>");
  if (background) {
    parts.push(`<rect id="background" width="${width}" height="${height}" fill="${background}"/>`);
  }
  if (blocks.length) parts.push(`<g id="tiles" fill="${tile.color}">`, ...blocks, "</g>");
  chars.forEach((char) => {
    const fill = tile?.chars.has(char)
      ? tile.ink
      : accent?.chars.has(char)
        ? accent.color
        : INK_COLOR;
    const text = outlines.has(char)
      ? ""
      : ` font-family="monospace" font-size="${num(charSize)}" text-anchor="middle" dominant-baseline="central"`;
    parts.push(
      `<g id="glyph-${escapeXML(char)}" fill="${fill}"${text}>`,
      ...cells.get(char),
      "</g>",
    );
  });
  parts.push("</svg>");
  return parts.join("\n");
};
