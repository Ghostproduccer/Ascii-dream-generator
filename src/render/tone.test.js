import { describe, expect, it } from "vitest";
import { computeLevels, keyOutBlack, luma, smoothLevels, sortByCoverage } from "./tone";

const pixels = (...values) => {
  const rgba = new Uint8ClampedArray(values.length * 4);
  values.forEach(([v, a = 255], i) => rgba.set([v, v, v, a], i * 4));
  return rgba;
};

describe("luma", () => {
  it("maps black and white to the ends and keeps greys", () => {
    expect(luma(0, 0, 0)).toBe(0);
    expect(luma(255, 255, 255)).toBeCloseTo(1);
    expect(luma(128, 128, 128)).toBeCloseTo(128 / 255);
  });

  it("weights green brightest and blue darkest", () => {
    expect(luma(0, 255, 0)).toBeGreaterThan(luma(255, 0, 0));
    expect(luma(255, 0, 0)).toBeGreaterThan(luma(0, 0, 255));
  });
});

describe("computeLevels", () => {
  it("finds the tonal range, ignoring outliers", () => {
    const values = Array.from({ length: 100 }, (_, i) => [50 + i]);
    values[0] = [0];
    values[99] = [255];
    const { lo, hi } = computeLevels(pixels(...values));
    expect(lo * 255).toBeGreaterThanOrEqual(50);
    expect(hi * 255).toBeLessThanOrEqual(150);
  });

  it("ignores transparent pixels", () => {
    const visible = Array.from({ length: 50 }, (_, i) => [i < 25 ? 100 : 200]);
    const { lo, hi } = computeLevels(pixels([0, 0], [255, 0], ...visible));
    expect(lo * 255).toBeCloseTo(100, 0);
    expect(hi * 255).toBeCloseTo(200, 0);
  });

  it("keeps a minimum span on flat images", () => {
    const { lo, hi } = computeLevels(pixels([120], [120], [120]));
    expect(hi - lo).toBeCloseTo(0.15);
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThanOrEqual(1);
  });

  it("falls back to the full range with nothing visible", () => {
    expect(computeLevels(pixels([10, 0]))).toEqual({ lo: 0, hi: 1 });
  });
});

describe("smoothLevels", () => {
  it("eases toward the new levels", () => {
    expect(smoothLevels({ lo: 0, hi: 1 }, { lo: 0.5, hi: 0.5 }, 0.5)).toEqual({
      lo: 0.25,
      hi: 0.75,
    });
  });

  it("takes the new levels when there is no history", () => {
    expect(smoothLevels(null, { lo: 0.1, hi: 0.9 }, 0.2)).toEqual({ lo: 0.1, hi: 0.9 });
  });
});

describe("sortByCoverage", () => {
  it("sorts from least ink and normalises to 0..1", () => {
    const { chars, coverage } = sortByCoverage(["@", ".", " ", "+"], [0.4, 0.05, 0, 0.2]);
    expect(chars).toEqual([" ", ".", "+", "@"]);
    expect(coverage[0]).toBe(0);
    expect(coverage[3]).toBe(1);
    expect(coverage[2]).toBeCloseTo(0.5);
  });

  it("keeps charset order for equal coverage", () => {
    expect(sortByCoverage(["b", "a", " "], [0.3, 0.3, 0]).chars).toEqual([" ", "b", "a"]);
  });

  it("handles a charset with no contrast", () => {
    expect(sortByCoverage(["a", "b"], [0.2, 0.2]).coverage).toEqual([0, 0]);
  });
});

describe("keyOutBlack", () => {
  it("makes black transparent and keeps full-bright glyph colours", () => {
    const px = Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255, 255, 122, 26, 255]);
    expect([...keyOutBlack(px)]).toEqual([0, 0, 0, 0, 255, 255, 255, 255, 255, 122, 26, 255]);
  });

  it("turns anti-aliased edges into partial alpha of the glyph's colour", () => {
    const px = Uint8ClampedArray.from([64, 64, 64, 255, 128, 61, 13, 255]);
    expect([...keyOutBlack(px)]).toEqual([255, 255, 255, 64, 255, 122, 26, 128]);
  });

  it("reproduces the original when laid back over black", () => {
    const original = [200, 100, 50];
    const [r, g, b, a] = keyOutBlack(Uint8ClampedArray.from([...original, 255]));
    [r, g, b].forEach((c, i) =>
      expect(Math.abs((c * a) / 255 - original[i])).toBeLessThanOrEqual(1),
    );
  });
});
