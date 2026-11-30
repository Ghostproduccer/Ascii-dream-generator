import { FONT_URL } from "@/constants";

const XML_ENTITIES = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  "'": "&apos;",
  '"': "&quot;",
};

export const escapeXML = (str) => str.replace(/[<>&'"]/g, (char) => XML_ENTITIES[char]);

// Requires img.loadPixels() to have been called.
export const getBrightness = (img, col, row, cols, rows) => {
  const px = Math.floor((col * img.width) / cols);
  const py = Math.floor((row * img.height) / rows);
  const idx = 4 * (py * img.width + px);
  return (img.pixels[idx] + img.pixels[idx + 1] + img.pixels[idx + 2]) / 3;
};

// Splits [0, maxThreshold] into charSet.length equal buckets, one per char.
export const brightnessToChar = (brightness, charSet, maxThreshold, invert) => {
  const count = charSet.length;
  const ratio = Math.min(Math.max(brightness / maxThreshold, 0), 1);
  const index = Math.min(count - 1, Math.floor(ratio * count));
  return charSet.charAt(invert ? count - 1 - index : index);
};

export const computeGrid = (width, height, charSize) => {
  const cols = Math.max(1, Math.floor(width / charSize));
  const rows = Math.max(1, Math.floor(height / charSize));
  return { cols, rows, tileW: width / cols, tileH: height / rows };
};

export const buildSvg = ({ lines, width, height, charSize, tileW, tileH }) => {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<style>@font-face { font-family: 'SourceCodePro-ASCII'; src: url('${FONT_URL}'); font-weight: bold; }</style>`,
    `<g font-family="'SourceCodePro-ASCII', 'Source Code Pro', monospace" font-weight="bold" font-size="${charSize}px" fill="white" text-anchor="middle" dominant-baseline="middle">`,
  ];

  lines.forEach((line, row) => {
    const y = (row * tileH + tileH / 2).toFixed(1);
    Array.from(line).forEach((char, col) => {
      if (char === " ") return;
      const x = (col * tileW + tileW / 2).toFixed(1);
      parts.push(`<text x="${x}" y="${y}">${escapeXML(char)}</text>`);
    });
  });

  parts.push("</g>", "</svg>");
  return parts.join("\n");
};
