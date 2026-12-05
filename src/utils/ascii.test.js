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

  it("colours accent characters", () => {
    const accented = buildSvg({
      lines: ["ab"],
      width: 20,
      height: 10,
      charSize: 10,
      tileW: 10,
      tileH: 10,
      accent: { chars: new Set(["b"]), color: "#ff7a1a" },
    });
    expect(accented).toContain('<text x="5.0" y="5.0">a</text>');
    expect(accented).toContain('<text x="15.0" y="5.0" fill="#ff7a1a">b</text>');
  });

  it("applies per-cell colour and size, with the accent taking priority", () => {
    const styled = buildSvg({
      lines: ["ab"],
      width: 20,
      height: 10,
      charSize: 10,
      tileW: 10,
      tileH: 10,
      accent: { chars: new Set(["b"]), color: "#ff7a1a" },
      cellStyle: () => ({ fill: "#00ff00", scale: 0.5 }),
    });
    expect(styled).toContain('<text x="5.0" y="5.0" fill="#00ff00" font-size="5.0px">a</text>');
    expect(styled).toContain('<text x="15.0" y="5.0" fill="#ff7a1a" font-size="5.0px">b</text>');
  });
});
