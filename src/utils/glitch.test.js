import { describe, expect, it } from "vitest";
import { createRandom, glitchPixels } from "./glitch";

// 64x64 RGBA gradient.
const W = 64;
const H = 64;
const source = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) {
  source.set([(i % W) * 4, Math.floor(i / W) * 4, 128, 255], i * 4);
}
const changed = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0);

describe("createRandom", () => {
  it("repeats for the same seed and differs between seeds", () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const c = createRandom(7);
    const seqA = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(seqA);
    expect([c(), c(), c()]).not.toEqual(seqA);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
  });
});

describe("glitchPixels", () => {
  it("returns an untouched copy at 0", () => {
    const out = glitchPixels(source, W, H, 0, 1);
    expect(out).not.toBe(source);
    expect(changed(out, source)).toBe(0);
  });

  it("never modifies the input", () => {
    const copy = new Uint8ClampedArray(source);
    glitchPixels(source, W, H, 100, 1);
    expect(changed(copy, source)).toBe(0);
  });

  it("is reproducible for a seed and corrupts more as the amount grows", () => {
    const light = glitchPixels(source, W, H, 20, 3);
    const heavy = glitchPixels(source, W, H, 100, 3);
    expect(changed(glitchPixels(source, W, H, 100, 3), heavy)).toBe(0);
    expect(changed(light, source)).toBeGreaterThan(0);
    expect(changed(heavy, source)).toBeGreaterThan(changed(light, source));
  });

  it("keeps alpha and size intact", () => {
    const out = glitchPixels(source, W, H, 100, 9);
    expect(out.length).toBe(source.length);
    for (let i = 3; i < out.length; i += 4) expect(out[i]).toBe(255);
  });
});
