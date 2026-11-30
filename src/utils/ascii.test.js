import { describe, expect, it } from "vitest";
import { brightnessToChar, buildSvg, computeGrid, escapeXML, getBrightness } from "./ascii";

describe("escapeXML", () => {
  it("escapes all XML special characters", () => {
    expect(escapeXML(`<a href='x'>"&"</a>`)).toBe(
      "&lt;a href=&apos;x&apos;&gt;&quot;&amp;&quot;&lt;/a&gt;",
    );
  });
});

describe("getBrightness", () => {
  // 2x1 image: black pixel, then white pixel.
  const img = { width: 2, height: 1, pixels: [0, 0, 0, 255, 255, 255, 255, 255] };

  it("averages the RGB channels of the sampled pixel", () => {
    expect(getBrightness(img, 0, 0, 2, 1)).toBe(0);
    expect(getBrightness(img, 1, 0, 2, 1)).toBe(255);
  });
});

describe("brightnessToChar", () => {
  const charSet = "@. ";

  it("maps dark to the first char and bright to the last", () => {
    expect(brightnessToChar(0, charSet, 255, false)).toBe("@");
    expect(brightnessToChar(255, charSet, 255, false)).toBe(" ");
  });

  it("reverses the mapping when inverted", () => {
    expect(brightnessToChar(0, charSet, 255, true)).toBe(" ");
    expect(brightnessToChar(255, charSet, 255, true)).toBe("@");
  });

  it("gives every char an equal share of the brightness range", () => {
    const counts = (invert) => {
      const result = {};
      for (let b = 0; b < 100; b++) {
        const char = brightnessToChar(b, "abcd", 100, invert);
        result[char] = (result[char] ?? 0) + 1;
      }
      return result;
    };
    expect(counts(false)).toEqual({ a: 25, b: 25, c: 25, d: 25 });
    expect(counts(true)).toEqual({ a: 25, b: 25, c: 25, d: 25 });
  });

  it("clamps brightness above the threshold", () => {
    expect(brightnessToChar(250, charSet, 100, false)).toBe(" ");
    expect(brightnessToChar(250, charSet, 100, true)).toBe("@");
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
