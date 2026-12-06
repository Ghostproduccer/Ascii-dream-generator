import { describe, expect, it } from "vitest";
import { buildSvg, computeGrid, escapeXML, fitRect } from "./ascii";

describe("escapeXML", () => {
  it("escapes all XML special characters", () => {
    expect(escapeXML(`<a href='x'>"&"</a>`)).toBe(
      "&lt;a href=&apos;x&apos;&gt;&quot;&amp;&quot;&lt;/a&gt;",
    );
  });
});

describe("computeGrid", () => {
  it("fills the area with whole cells", () => {
    expect(computeGrid(700, 700, 10)).toEqual({ cols: 70, rows: 70, tileW: 10, tileH: 10 });
    const { cols, tileW } = computeGrid(700, 700, 6);
    expect(cols).toBe(116);
    expect(cols * tileW).toBeCloseTo(700);
  });

  it("never returns zero cells", () => {
    expect(computeGrid(5, 5, 10)).toMatchObject({ cols: 1, rows: 1 });
  });
});

describe("fitRect", () => {
  it("stretches over the whole area", () => {
    expect(fitRect(100, 400, 800, 600, true)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it("fits a tall source by height, centred horizontally", () => {
    expect(fitRect(300, 600, 800, 600, false)).toEqual({ x: 250, y: 0, width: 300, height: 600 });
  });

  it("fits a wide source by width, centred vertically", () => {
    expect(fitRect(1600, 600, 800, 600, false)).toEqual({ x: 0, y: 150, width: 800, height: 300 });
  });

  it("fills the area when the ratios match", () => {
    expect(fitRect(400, 300, 800, 600, false)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it("falls back to the whole area before the size is known", () => {
    expect(fitRect(0, 0, 800, 600, false)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
});

describe("buildSvg", () => {
  const base = { width: 20, height: 20, charSize: 10, tileW: 10, tileH: 10 };
  const outlines = new Map([
    ["@", "M0 0L1 1Z"],
    ["#", "M2 2L3 3Z"],
  ]);

  it("defines each outline once and places cells with <use>", () => {
    const svg = buildSvg({ ...base, lines: ["@#", " @"], outlines, order: ["#", "@"] });
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg).toContain('<path id="g1" d="M0 0L1 1Z"/>');
    expect(svg).toContain('<use xlink:href="#g1" transform="translate(5 5) scale(0.1)"/>');
    expect(svg).toContain('<use xlink:href="#g1" transform="translate(15 15) scale(0.1)"/>');
    expect(svg).toContain('<use xlink:href="#g0" transform="translate(15 5) scale(0.1)"/>');
    expect(svg).toContain('viewBox="0 0 20 20"');
  });

  it("groups cells into one layer per character, in the given order", () => {
    const svg = buildSvg({ ...base, lines: ["@#"], outlines, order: ["#", "@"] });
    expect(svg.indexOf('<g id="glyph-#"')).toBeLessThan(svg.indexOf('<g id="glyph-@"'));
    expect(svg.match(/<g /g)).toHaveLength(2);
  });

  it("adds a background layer only when asked", () => {
    expect(buildSvg({ ...base, lines: ["@"], outlines })).not.toContain("<rect");
    expect(buildSvg({ ...base, lines: ["@"], outlines, background: "#000000" })).toContain(
      '<rect id="background" width="20" height="20" fill="#000000"/>',
    );
  });

  it("falls back to escaped text for characters without an outline", () => {
    const svg = buildSvg({ ...base, lines: ["<"], outlines });
    expect(svg).toContain('<g id="glyph-&lt;" fill="#ffffff" font-family="monospace"');
    expect(svg).toContain('<text x="5" y="5">&lt;</text>');
    expect(svg).not.toContain("<defs>");
  });

  it("colours accents per layer and cells by their style, with the accent first", () => {
    const svg = buildSvg({
      ...base,
      lines: ["@#"],
      outlines,
      order: ["#", "@"],
      accent: { chars: new Set(["#"]), color: "#ff7a1a" },
      cellStyle: () => ({ fill: "#00ff00", scale: 0.5 }),
    });
    expect(svg).toContain('<g id="glyph-#" fill="#ff7a1a">');
    expect(svg).toContain('<use xlink:href="#g0" transform="translate(15 5) scale(0.05)"/>');
    expect(svg).toContain(
      '<use xlink:href="#g1" transform="translate(5 5) scale(0.05)" fill="#00ff00"/>',
    );
  });

  it("draws tile glyphs in their ink on an accent block, under the glyphs", () => {
    const svg = buildSvg({
      ...base,
      lines: ["@#"],
      outlines,
      order: ["#", "@"],
      tile: { chars: new Set(["#"]), color: "#ff7a1a", ink: "#000000" },
      cellStyle: () => ({ fill: "#00ff00" }),
    });
    expect(svg).toContain('<g id="tiles" fill="#ff7a1a">');
    expect(svg).toContain('<rect x="10" y="0" width="10" height="10"/>');
    expect(svg).toContain('<g id="glyph-#" fill="#000000">');
    expect(svg).toContain('<use xlink:href="#g0" transform="translate(15 5) scale(0.1)"/>');
    expect(svg.indexOf('id="tiles"')).toBeLessThan(svg.indexOf('id="glyph-#"'));
  });
});
