import { describe, expect, it } from "vitest";
import { buildSvg, computeGrid, escapeXML } from "./ascii";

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

describe("buildSvg", () => {
  const svg = buildSvg({
    lines: ["<a", " b"],
    width: 20,
    height: 20,
    charSize: 10,
    tileW: 10,
    tileH: 10,
  });

  it("escapes characters and positions them at cell centers", () => {
    expect(svg).toContain('<text x="5.0" y="5.0">&lt;</text>');
    expect(svg).toContain('<text x="15.0" y="5.0">a</text>');
    expect(svg).toContain('<text x="15.0" y="15.0">b</text>');
  });

  it("skips spaces", () => {
    expect(svg.match(/<text /g)).toHaveLength(3);
  });
});
