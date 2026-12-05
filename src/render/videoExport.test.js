import { describe, expect, it } from "vitest";
import { avcCodec, videoBitrate } from "./videoExport";

describe("avcCodec", () => {
  it("picks the lowest H.264 level that fits size and rate", () => {
    expect(avcCodec(1920, 1080, 30)).toBe("avc1.640028"); // 4.0
    expect(avcCodec(1920, 1440, 30)).toBe("avc1.640032"); // 5.0
    expect(avcCodec(1080, 1920, 60)).toBe("avc1.64002a"); // 4.2
    expect(avcCodec(3840, 2160, 30)).toBe("avc1.640033"); // 5.1
    expect(avcCodec(3840, 2880, 30)).toBe("avc1.64003c"); // 6.0: past 5.x's frame size
  });

  it("gives up past the largest level", () => {
    expect(avcCodec(16384, 16384, 60)).toBeNull();
  });
});

describe("videoBitrate", () => {
  it("scales with pixels and rate, within bounds", () => {
    expect(videoBitrate(1920, 1080, 30)).toBe(Math.round(1920 * 1080 * 30 * 0.2));
    expect(videoBitrate(320, 240, 24)).toBe(8e6);
    expect(videoBitrate(3840, 2880, 60)).toBe(80e6);
  });
});
