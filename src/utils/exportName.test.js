import { describe, expect, it } from "vitest";
import { exportName, pixelSize } from "./exportName";

describe("pixelSize", () => {
  it("puts the long side on the longer axis, with even sides", () => {
    expect(pixelSize(3840, 4 / 3)).toEqual({ width: 3840, height: 2880 });
    expect(pixelSize(1920, 9 / 16)).toEqual({ width: 1080, height: 1920 });
    expect(pixelSize(1920, 1)).toEqual({ width: 1920, height: 1920 });
  });

  it("rounds odd results to even", () => {
    const { width, height } = pixelSize(1920, 924 / 520);
    expect(width).toBe(1920);
    expect(height % 2).toBe(0);
  });
});

describe("exportName", () => {
  it("names the shape, size and time", () => {
    const date = new Date(2026, 11, 5, 22, 31, 1);
    expect(exportName({ format: "4:3", width: 3840, height: 2880, ext: "png", date })).toBe(
      "ascii-dream_4x3_3840x2880_20261205-223101.png",
    );
    expect(exportName({ format: "source", width: 80, height: 60, ext: "txt", date })).toBe(
      "ascii-dream_source_80x60_20261205-223101.txt",
    );
  });
});
