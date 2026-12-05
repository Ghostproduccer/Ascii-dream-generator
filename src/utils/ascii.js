import { INK_COLOR } from "@/constants";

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

// Where a w x h source goes in a W x H area: stretched over all of it, or
// fitted whole (as big as possible, undistorted) and centred.
export const fitRect = (w, h, W, H, stretch) => {
  if (stretch || !w || !h) return { x: 0, y: 0, width: W, height: H };
  const scale = Math.min(W / w, H / h);
  const width = w * scale;
  const height = h * scale;
  return { x: (W - width) / 2, y: (H - height) / 2, width, height };
};

const num = (v) => String(Math.round(v * 100) / 100);

// outlines: Map char -> path data centred on (0, 0) at font size `unit`;
// characters without one (not in the font) fall back to <text>.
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
  cellStyle,
}) => {
  const cells = new Map();
  lines.forEach((line, row) => {
    Array.from(line).forEach((char, col) => {
      if (char === " ") return;
      const x = num(col * tileW + tileW / 2);
      const y = num(row * tileH + tileH / 2);
      const style = cellStyle?.(row, col) ?? {};
      const accented = accent?.chars.has(char);
      const fill = !accented && style.fill ? ` fill="${style.fill}"` : "";
      const scale = style.scale !== undefined && style.scale < 1 ? style.scale : 1;
      if (!cells.has(char)) cells.set(char, []);
      cells
        .get(char)
        .push(
          outlines.has(char)
            ? `<use xlink:href="#${glyphId(char, order)}" transform="translate(${x} ${y}) scale(${num((charSize / unit) * scale)})"${fill}/>`
            : `<text x="${x}" y="${y}"${fill}${scale < 1 ? ` font-size="${num(charSize * scale)}"` : ""}>${escapeXML(char)}</text>`,
        );
    });
  });

  const chars = [
    ...order.filter((c) => cells.has(c)),
    ...[...cells.keys()].filter((c) => !order.includes(c)),
  ];
  const defs = chars
    .filter((char) => outlines.has(char))
    .map((char) => `<path id="${glyphId(char, order)}" d="${outlines.get(char)}"/>`);

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (defs.length) parts.push("<defs>", ...defs, "</defs>");
  if (background) {
    parts.push(`<rect id="background" width="${width}" height="${height}" fill="${background}"/>`);
  }
  chars.forEach((char) => {
    const fill = accent?.chars.has(char) ? accent.color : INK_COLOR;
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

const glyphId = (char, order) => {
  const i = order.indexOf(char);
  return i >= 0 ? `g${i}` : `u${char.codePointAt(0).toString(16)}`;
};
