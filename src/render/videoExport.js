// H.264 levels: [level_idc, max macroblocks per frame, max macroblocks per second].
const AVC_LEVELS = [
  [0x28, 8192, 245760], // 4.0
  [0x2a, 8704, 522240], // 4.2
  [0x32, 22080, 589824], // 5.0
  [0x33, 36864, 983040], // 5.1
  [0x34, 36864, 2073600], // 5.2
  [0x3c, 139264, 4177920], // 6.0
  [0x3d, 139264, 8355840], // 6.1
  [0x3e, 139264, 16711680], // 6.2
];

export function avcCodec(width, height, fps) {
  const perFrame = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = AVC_LEVELS.find(([, frame, rate]) => perFrame <= frame && perFrame * fps <= rate);
  return level ? `avc1.6400${level[0].toString(16).padStart(2, "0")}` : null;
}

// Generous (~0.2 bits/pixel): fine glyph detail compresses badly.
export const videoBitrate = (width, height, fps) =>
  Math.round(Math.min(80e6, Math.max(8e6, width * height * fps * 0.2)));

export async function videoConfig(width, height, fps) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  const codec = avcCodec(width, height, fps);
  if (!codec) return null;
  const config = {
    codec,
    width,
    height,
    bitrate: videoBitrate(width, height, fps),
    framerate: fps,
    latencyMode: "quality",
    avc: { format: "avc" },
  };
  try {
    const { supported } = await VideoEncoder.isConfigSupported(config);
    return supported ? config : null;
  } catch {
    return null;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The canvas is captured right after drawFrame, in the same task, while the
// WebGL drawing buffer still holds the frame.
export async function encodeMp4({ canvas, config, fps, frames, drawFrame, onProgress, signal }) {
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: config.width, height: config.height, frameRate: fps },
    fastStart: "in-memory",
  });
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (failure = e),
  });
  encoder.configure(config);
  const frameUs = 1e6 / fps;
  const keyEvery = Math.round(fps * 2);

  try {
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
      if (failure) throw failure;
      await drawFrame(i);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(i * frameUs),
        duration: Math.round(frameUs),
      });
      encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4) await sleep(2);
      onProgress?.((i + 1) / frames);
    }
    await encoder.flush();
    if (failure) throw failure;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: "video/mp4" });
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
