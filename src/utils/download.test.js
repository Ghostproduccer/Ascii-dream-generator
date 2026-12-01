import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataUrlToBlob, saveFile } from "./download";

describe("dataUrlToBlob", () => {
  it("decodes base64 data URLs with their mime type", async () => {
    const bytes = [137, 80, 78, 71, 0, 255];
    const dataUrl = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;

    const blob = dataUrlToBlob(dataUrl);

    expect(blob.type).toBe("image/png");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual(bytes);
  });

  it("decodes percent-encoded data URLs", async () => {
    const blob = dataUrlToBlob("data:text/plain,hello%20world");

    expect(blob.type).toBe("text/plain");
    expect(await blob.text()).toBe("hello world");
  });
});

describe("saveFile", () => {
  let anchor;
  let share;
  let canShare;

  const stubEnvironment = ({ coarse }) => {
    vi.stubGlobal("matchMedia", (query) => ({ matches: coarse && query === "(pointer: coarse)" }));
    vi.stubGlobal("navigator", { share, canShare });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    anchor = { click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => anchor });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    share = vi.fn().mockResolvedValue(undefined);
    canShare = vi.fn().mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const blob = new Blob(["x"], { type: "image/png" });

  it("opens the share sheet on touch devices that can share the file", async () => {
    stubEnvironment({ coarse: true });

    await saveFile(blob, "ascii-dream.png");

    expect(share).toHaveBeenCalledOnce();
    const [file] = share.mock.calls[0][0].files;
    expect(file.name).toBe("ascii-dream.png");
    expect(file.type).toBe("image/png");
    expect(anchor.click).not.toHaveBeenCalled();
  });

  it("downloads on mouse devices, and revokes the URL later", async () => {
    stubEnvironment({ coarse: false });

    await saveFile(blob, "ascii-dream.png");

    expect(share).not.toHaveBeenCalled();
    expect(anchor.download).toBe("ascii-dream.png");
    expect(anchor.href).toBe("blob:fake");
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
  });

  it("downloads when the file type can't be shared", async () => {
    canShare.mockReturnValue(false);
    stubEnvironment({ coarse: true });

    await saveFile(blob, "ascii-dream.svg");

    expect(share).not.toHaveBeenCalled();
    expect(anchor.click).toHaveBeenCalledOnce();
  });

  it("downloads when the Web Share API is missing", async () => {
    canShare = undefined;
    stubEnvironment({ coarse: true });

    await saveFile(blob, "ascii-dream.png");

    expect(anchor.click).toHaveBeenCalledOnce();
  });

  it("does nothing when the user closes the share sheet", async () => {
    share.mockRejectedValue(new DOMException("cancelled", "AbortError"));
    stubEnvironment({ coarse: true });

    await saveFile(blob, "ascii-dream.png");

    expect(anchor.click).not.toHaveBeenCalled();
  });

  it("falls back to downloading when sharing fails", async () => {
    share.mockRejectedValue(new DOMException("blocked", "NotAllowedError"));
    stubEnvironment({ coarse: true });

    await saveFile(blob, "ascii-dream.png");

    expect(anchor.click).toHaveBeenCalledOnce();
  });
});
