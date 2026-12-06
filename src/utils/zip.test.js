import { describe, expect, it } from "vitest";
import { crc32, createZip } from "./zip";

const bytes = (text) => new TextEncoder().encode(text);

describe("crc32", () => {
  it("matches the standard check values", () => {
    expect(crc32(bytes("hello"))).toBe(0x3610a686);
    expect(crc32(bytes("123456789"))).toBe(0xcbf43926);
  });
});

describe("createZip", () => {
  it("lays out headers, data and the central directory", async () => {
    const files = [
      { name: "frame_0001.png", data: bytes("one") },
      { name: "frame_0002.png", data: bytes("two!") },
    ];
    const zip = new Uint8Array(await createZip(files).arrayBuffer());
    const view = new DataView(zip.buffer);

    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(crc32(bytes("one")));
    expect(new TextDecoder().decode(zip.subarray(30, 44))).toBe("frame_0001.png");
    expect(new TextDecoder().decode(zip.subarray(44, 47))).toBe("one");

    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const centralStart = view.getUint32(end + 16, true);
    expect(view.getUint32(centralStart, true)).toBe(0x02014b50);
    // The second entry's local header offset points at its signature.
    const second = centralStart + 46 + 14;
    const secondOffset = view.getUint32(second + 42, true);
    expect(view.getUint32(secondOffset, true)).toBe(0x04034b50);
  });
});
