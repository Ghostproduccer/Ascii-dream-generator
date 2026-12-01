import { FONT_URL } from "@/constants";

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
