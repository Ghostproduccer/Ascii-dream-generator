import { describe, expect, it } from "vitest";
import { MAX_RATIO, frameSize, growFrame } from "./frame";

describe("frameSize", () => {
  it("gives the base for 4:3", () => {
    expect(frameSize(4 / 3, 800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("keeps about the same area, with even sides", () => {
    for (const r of [16 / 9, 9 / 16, 1, 1.5]) {
      const { width, height } = frameSize(r, 800, 600);
      expect(width % 2).toBe(0);
      expect(height % 2).toBe(0);
      expect(width / height).toBeCloseTo(r, 1);
      expect((width * height) / 480000).toBeCloseTo(1, 1);
    }
  });

  it("mirrors 16:9 and 9:16", () => {
    expect(frameSize(16 / 9, 800, 600)).toEqual({ width: 924, height: 520 });
    expect(frameSize(9 / 16, 800, 600)).toEqual({ width: 520, height: 924 });
  });

  it("clamps extreme ratios and falls back to the base", () => {
    expect(frameSize(10, 800, 600)).toEqual(frameSize(MAX_RATIO, 800, 600));
    expect(frameSize(0, 800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("growFrame", () => {
  it("widens for a wide screen and heightens for a tall one", () => {
    expect(growFrame({ width: 800, height: 600 }, 16 / 9)).toEqual({ width: 1067, height: 600 });
    expect(growFrame({ width: 800, height: 600 }, 0.5)).toEqual({ width: 800, height: 1600 });
  });

  it("is unchanged on a screen of its own shape", () => {
    expect(growFrame({ width: 924, height: 520 }, 924 / 520)).toEqual({ width: 924, height: 520 });
  });
});
