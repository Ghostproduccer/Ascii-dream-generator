<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  CANVAS_COLOR,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MOTION_LOOP_SECONDS,
  ACCENT_COLOR,
  CHARSETS,
  DESKTOP_MEDIA_QUERY,
  FORMATS,
  LANDSCAPE_PHONE_MEDIA_QUERY,
  PIXEL_DENSITY,
  EXPORT_SIZES,
  VIDEO_TYPES,
} from "@/constants";
import { buildSvg, computeGrid, fitRect } from "@/utils/ascii";
import { frameSize, growFrame } from "@/utils/frame";
import { exportName, pixelSize } from "@/utils/exportName";
import { createZip } from "@/utils/zip";
import { loadOutlines, OUTLINE_UNIT } from "@/render/svgOutlines";
import { encodeMp4, videoBitrate, videoConfig } from "@/render/videoExport";
import { dataUrlToBlob, saveFile } from "@/utils/download";
import { usePinchZoom } from "@/composables/usePinchZoom";
import { EMPTY_CELL, MAX_GLYPHS, createAsciiRenderer } from "@/render/asciiRenderer";
import { SCALE_MIN } from "@/render/shaders";
import { IDENTITY, clipScale, reliefCamera } from "@/render/camera";
import { buildGlyphAtlas, loadGlyphFont, measureGlyphs } from "@/render/glyphAtlas";
import { computeLevels, keyOutBlack, smoothLevels, sortByCoverage } from "@/render/tone";

const props = defineProps({
  // { kind: "image" | "video", url } | { kind: "webcam", stream, mirrored }
  source: { type: Object, default: null },
  // 0..100 each; contrast 50 = neutral.
  contrast: { type: Number, default: 50 },
  blackPoint: { type: Number, default: 10 },
  invert: { type: Boolean, default: false },
  // true: stretched to fill the canvas; false: the whole image fits in it.
  stretch: { type: Boolean, default: true },
  charSize: { type: Number, default: 10 },
  charSet: { type: String, default: "@%#*+=-:. " },
  glitch: { type: Number, default: 0 },
  // Glyphs shrink with their ink (halftone-like), and/or take the image's colour.
  scale: { type: Boolean, default: false },
  color: { type: Boolean, default: false },
  // 3D relief, and its depth 0..100.
  relief: { type: Boolean, default: false },
  depth: { type: Number, default: 25 },
  // Animates what is on: the glitch re-rolls, the relief breathes.
  motion: { type: Boolean, default: false },
  format: { type: String, default: "4:3" },
  fullscreen: { type: Boolean, default: false },
});

const canvasContainer = ref(null);
const recording = ref(false);
// "loop" (image, one motion loop) | "file" (a whole video) | "live" (webcam, until Stop)
const recordingKind = ref(null);
const progress = ref(0); // 0..1 through a whole-video recording
// The current source's kind, once loaded: "image" | "video" | "webcam".
const mediaKind = ref(null);
const playing = ref(false);
const aspect = ref(CANVAS_WIDTH / CANVAS_HEIGHT);
const viewport = ref(null);
const emit = defineEmits(["exit-fullscreen"]);
const { scale: zoom, reset: resetZoom } = usePinchZoom(viewport, {
  onDoubleTap: () => {
    if (!props.fullscreen) return false;
    emit("exit-fullscreen");
    return true;
  },
});

// Relief lift at Depth 100, in image heights / 2 (camera ≈ 6.3 away).
const DEPTH_MAX = 4.5;
const BREATH = 0.25;
const TILT_PER_PX = 0.006;
const MAX_TILT = 0.9;

// Clean (black point) at 100: this share of the ink range stays empty.
const BLACK_POINT_MAX = 0.9;
// Auto-levels: size of the image they're measured on, and how fast they follow
// a playing video (per frame; 1 = jump).
const STATS_W = 80;
const STATS_H = 60;
const LEVELS_EASE = 0.15;

// Not reactive on purpose: GPU and frame state the template never renders.
let canvas = null;
let renderer = null;
let fontFamily = null;
let sourceMedia = null; // the decoded <img> or the playing <video>
let mirrored = false; // front webcam: drawn as a mirror
let sourceCanvas = null; // the source at sampling size, kept to rebuild a lost context
let sourceCtx = null;
let statsCtx = null; // a tiny copy of the source, read back for auto-levels
let levels = { lo: 0, hi: 1 };
let glyphChars = []; // the glyphs the atlas holds, from least ink
let dithered = false; // the charset asks for dithering
let accentFrom = 0; // glyphs from this index up are drawn in the accent colour
const ACCENT_RGB = [1, 3, 5].map((i) => parseInt(ACCENT_COLOR.slice(i, i + 2), 16) / 255);
let frameDirty = false; // a new video frame is waiting to be uploaded
let loadToken = 0; // bumps on every source change, so stale loads give up
let liveRecorder = null;
let seed = 0; // glitch pattern, new for every source
let atlasDirty = true;
let pendingFrame = null; // a one-off redraw (motion off)
let loopFrame = null; // the animation loop (motion on)
let loopStart = 0;
let recordingMotion = null; // true: motion forced on while a video records
const tilt = { yaw: 0, pitch: 0 };

let frame = { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, density: PIXEL_DENSITY, bleed: 0 };
// 3D in the framed layouts: the canvas reaches this share of the frame past
// each edge, so lifted glyphs break out of the border. Live view only.
const BLEED = 0.25;
// The brightest glyphs start to spill at this Depth (0..1).
const SPILL_DEPTH = 0.6;
const bleeding = ref(false);
const frameRatio = ref(CANVAS_WIDTH / CANVAS_HEIGHT);
let framedLayout = null;
const MAX_CANVAS_SIDE = 4096;
let containerSize = { width: 0, height: 0 };
let resizeObserver = null;

const activeMotion = () => recordingMotion ?? props.motion;
const grid = () => computeGrid(frame.width, frame.height, props.charSize);

function formatFrame() {
  const format = FORMATS.find((f) => f.value === props.format) ?? FORMATS[0];
  let ratio = format.ratio;
  if (ratio === null && sourceMedia) {
    const [w, h] = mediaSize(sourceMedia);
    ratio = w && h ? w / h : null;
  }
  return frameSize(ratio, CANVAS_WIDTH, CANVAS_HEIGHT);
}

const capDensity = (density, { width, height }, bleed) => {
  const k = 1 + 2 * bleed;
  return (
    Math.round(
      Math.min(density, MAX_CANVAS_SIDE / (width * k), MAX_CANVAS_SIDE / (height * k)) * 100,
    ) / 100
  );
};

function wantsBleed() {
  framedLayout ??= window.matchMedia(`${DESKTOP_MEDIA_QUERY}, ${LANDSCAPE_PHONE_MEDIA_QUERY}`);
  return props.relief && !props.fullscreen && zoom.value === 1 && framedLayout.matches;
}

function sizeCanvas() {
  const k = 1 + 2 * frame.bleed;
  canvas.width = Math.round(frame.width * frame.density * k);
  canvas.height = Math.round(frame.height * frame.density * k);
  bleeding.value = frame.bleed > 0;
  frameRatio.value = frame.width / frame.height;
}

// Recordings and exports keep the canvas size they started with.
function targetFrame() {
  if (recording.value || exporting) return frame;
  const base = formatFrame();
  aspect.value = base.width / base.height;
  const { width: cw, height: ch } = containerSize;
  if (!props.fullscreen || !cw || !ch) {
    const bleed = wantsBleed() ? BLEED : 0;
    return { ...base, bleed, density: capDensity(PIXEL_DENSITY, base, bleed) };
  }
  const grown = growFrame(base, cw / ch);
  const screenDensity = (cw * (window.devicePixelRatio || 1)) / grown.width;
  return { ...grown, bleed: 0, density: capDensity(screenDensity, grown, 0) };
}

// Redraws at once: resizing clears the canvas.
function syncFrame() {
  if (!canvas) return;
  const next = targetFrame();
  if (
    next.width === frame.width &&
    next.height === frame.height &&
    next.density === frame.density &&
    next.bleed === frame.bleed
  ) {
    return;
  }
  frame = next;
  sizeCanvas();
  sourceCanvas.width = frame.width;
  sourceCanvas.height = frame.height;
  sourceCtx.imageSmoothingQuality = "high"; // a resize resets the context
  resetZoom();
  atlasDirty = true;
  paintSource();
  drawNow();
}

function ensureAtlas(cols) {
  if (!atlasDirty || !fontFamily) return;
  // Ordered by measured ink, so tones step evenly whatever the charset order.
  const { chars, coverages } = measureGlyphs(props.charSet, fontFamily);
  const sorted = sortByCoverage(chars.slice(0, MAX_GLYPHS), coverages.slice(0, MAX_GLYPHS));
  // The tile row must fit the GPU's texture limit (big characters at 4K).
  const naturalTile = Math.ceil((frame.width * frame.density) / cols);
  const tilePx = Math.min(naturalTile, Math.floor(renderer.maxSize() / sorted.chars.length));
  glyphChars = sorted.chars;
  const info = CHARSETS.find((c) => c.value === props.charSet) ?? {};
  dithered = !!info.dither;
  accentFrom = glyphChars.length - (info.accent ?? 0);
  const { canvas: atlas, count } = buildGlyphAtlas(
    glyphChars,
    tilePx,
    props.charSize * frame.density * (tilePx / naturalTile),
    fontFamily,
  );
  renderer.setAtlas(atlas, count, tilePx, sorted.coverage);
  atlasDirty = false;
}

function drawNow(phase = null) {
  if (!renderer) return;
  // Video: upload the newest frame (every frame where we can't tell).
  if (isVideo() && (frameDirty || !HAS_FRAME_CALLBACK)) {
    paintSource();
    frameDirty = false;
  }
  const { cols, rows } = grid();
  ensureAtlas(cols);
  if (!renderer.ready) return;

  const moving = phase !== null || activeMotion();
  const elapsed = (performance.now() - loopStart) / 1000;
  phase ??= moving ? (elapsed % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS : 0;
  // Breath: full depth at the loop's start (and when still), easing off mid-loop.
  const breath = 1 - BREATH * (0.5 - 0.5 * Math.cos(phase * Math.PI * 2));

  renderer.draw({
    cols,
    rows,
    levels,
    contrast: props.contrast / 100,
    blackPoint: (props.blackPoint / 100) * BLACK_POINT_MAX,
    dither: dithered ? 1 : 0,
    scale: props.scale,
    color: props.color,
    accentFrom,
    accentColor: ACCENT_RGB,
    invert: props.invert,
    strength: props.glitch / 100,
    seed,
    phase,
    live: moving,
    viewProj: clipScale(
      1 / (1 + 2 * frame.bleed),
      props.relief ? reliefCamera(tilt.pitch, tilt.yaw, frame.width / frame.height) : IDENTITY,
    ),
    bleed: frame.bleed,
    spillLift: SPILL_DEPTH * DEPTH_MAX * breath,
    depth: props.relief ? (props.depth / 100) * DEPTH_MAX * breath : 0,
  });
}

// ---- Frame scheduling: a loop while something moves, one-off redraws otherwise ----
function requestDraw() {
  if (offline || loopFrame !== null || pendingFrame !== null) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = null;
    drawNow();
  });
}

function tick() {
  loopFrame = requestAnimationFrame(tick);
  drawNow();
}

function syncLoop() {
  if (offline) return;
  const moving = activeMotion() || videoPlaying();
  if (moving && loopFrame === null) {
    loopStart = performance.now();
    cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    tick();
  } else if (!moving && loopFrame !== null) {
    cancelAnimationFrame(loopFrame);
    loopFrame = null;
    requestDraw();
  }
}

// ---- Renderer lifetime ----
function initRenderer() {
  try {
    renderer = createAsciiRenderer(canvas);
  } catch (e) {
    renderer = null;
    console.error(e);
    return;
  }
  atlasDirty = true;
  paintSource(); // after a lost context: re-upload the current image / frame
  requestDraw();
}

// ---- Source: an image, a video file or the webcam ----
const HAS_FRAME_CALLBACK =
  typeof HTMLVideoElement !== "undefined" &&
  "requestVideoFrameCallback" in HTMLVideoElement.prototype;

const isVideo = () => sourceMedia instanceof HTMLVideoElement;
const videoPlaying = () => isVideo() && !sourceMedia.paused && !sourceMedia.ended;
const mediaSize = (m) =>
  m instanceof HTMLVideoElement ? [m.videoWidth, m.videoHeight] : [m.naturalWidth, m.naturalHeight];

// Draws the current image / video frame at sampling size (stretched or
// fitted, see fitRect; the bands left around a fit stay transparent, so they
// render no glyphs) and uploads it.
function paintSource() {
  if (!sourceMedia || !sourceCtx) return;
  const [w, h] = mediaSize(sourceMedia);
  if (!w || !h) return; // a video without its first frame yet
  const rect = fitRect(w, h, frame.width, frame.height, props.stretch);
  sourceCtx.clearRect(0, 0, frame.width, frame.height);
  sourceCtx.save();
  if (mirrored) {
    sourceCtx.translate(frame.width, 0);
    sourceCtx.scale(-1, 1);
  }
  sourceCtx.drawImage(sourceMedia, rect.x, rect.y, rect.width, rect.height);
  sourceCtx.restore();
  updateLevels();
  renderer?.setImage(sourceCanvas);
}

// Auto-levels from a tiny copy of the source; eased while a video plays.
function updateLevels() {
  statsCtx.clearRect(0, 0, STATS_W, STATS_H);
  statsCtx.drawImage(sourceCanvas, 0, 0, STATS_W, STATS_H);
  const next = computeLevels(statsCtx.getImageData(0, 0, STATS_W, STATS_H).data);
  levels = smoothLevels(levels, next, videoPlaying() || easeLevels ? LEVELS_EASE : 1);
}

function buildSource() {
  paintSource();
  requestDraw();
}

// Marks every new decoded frame, for as long as this video is the source.
function watchFrames(video) {
  if (!HAS_FRAME_CALLBACK) return;
  const onFrame = () => {
    if (video !== sourceMedia) return;
    frameDirty = true;
    requestDraw(); // also shows frames reached by seeking while paused
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}

const onPlayState = () => {
  playing.value = videoPlaying();
  if (!recording.value) syncLoop();
};

const onVideoResize = () => syncFrame();

function releaseVideo() {
  if (!isVideo()) return;
  const video = sourceMedia;
  video.removeEventListener("play", onPlayState);
  video.removeEventListener("pause", onPlayState);
  video.removeEventListener("resize", onVideoResize);
  video.pause();
  video.removeAttribute("src");
  video.srcObject = null;
  video.load(); // frees the decoder; fires "emptied" for anything awaiting it
  video.remove();
}

const once = (target, ...events) =>
  new Promise((resolve) => {
    const done = (event) => {
      events.forEach((name) => target.removeEventListener(name, done));
      resolve(event);
    };
    events.forEach((name) => target.addEventListener(name, done));
  });

async function createVideo(src) {
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.loop = src.kind === "video";
  // In the DOM (invisible): some mobile browsers don't decode off-DOM videos.
  video.className = "source-video";
  canvasContainer.value.appendChild(video);
  if (src.kind === "webcam") video.srcObject = src.stream;
  else video.src = src.url;
  if (video.readyState < 2) await once(video, "loadeddata", "error");
  if (video.error) {
    video.remove();
    throw video.error;
  }
  return video;
}

async function loadSource(src) {
  const token = ++loadToken;
  stopLiveRecording();
  if (!src) return;
  try {
    let media;
    if (src.kind === "image") {
      media = new Image();
      media.src = src.url;
      await media.decode();
    } else {
      media = await createVideo(src);
    }
    // Unmounted, or a newer source was chosen while this one loaded.
    if (!canvas || token !== loadToken) {
      if (media instanceof HTMLVideoElement) media.remove();
      return;
    }
    releaseVideo();
    sourceMedia = media;
    mirrored = src.kind === "webcam" && src.mirrored;
    mediaKind.value = src.kind;
    seed = Math.floor(Math.random() * 2 ** 32);
    resetZoom();
    syncFrame();
    if (isVideo()) {
      media.addEventListener("play", onPlayState);
      media.addEventListener("pause", onPlayState);
      media.addEventListener("resize", onVideoResize);
      watchFrames(media);
      frameDirty = true;
      await media.play().catch(() => {}); // autoplay refused: the play button starts it
      onPlayState();
    } else {
      playing.value = false;
      syncLoop();
    }
    buildSource();
  } catch (e) {
    console.error("Source load error:", e);
  }
}

// Video files only: the webcam is always live.
function togglePlay() {
  if (mediaKind.value !== "video" || recording.value) return;
  if (sourceMedia.paused) sourceMedia.play().catch(() => {});
  else sourceMedia.pause();
}

// ---- Exports ----
const hex = (v) => Math.round(v).toString(16).padStart(2, "0");

// One cell's colour and size in the SVG, as the glyph shaders draw it.
function cellStyle(i, inks, colors) {
  const style = {};
  if (props.scale) style.scale = SCALE_MIN + (1 - SCALE_MIN) * Math.sqrt(inks[i] / 255);
  if (props.color) {
    const rgb = colors.subarray(i * 3, i * 3 + 3);
    const peak = Math.max(...rgb);
    if (peak > 0) style.fill = `#${Array.from(rgb, (v) => hex((v / peak) * 255)).join("")}`;
  }
  return style;
}
// The flat character grid of the current frame, for SVG / TXT.
function currentLines() {
  const { cols, rows, indices, inks, colors } = renderer.readCells();
  const chars = glyphChars;
  const lines = [];
  for (let row = 0; row < rows; row++) {
    let line = "";
    for (let col = 0; col < cols; col++) {
      const index = indices[row * cols + col];
      line += index === EMPTY_CELL ? " " : (chars[index] ?? " ");
    }
    lines.push(line);
  }
  const { tileW, tileH } = grid();
  return {
    lines,
    width: frame.width,
    height: frame.height,
    charSize: props.charSize,
    accent: { chars: new Set(glyphChars.slice(accentFrom)), color: ACCENT_COLOR },
    cellStyle: (row, col) => cellStyle(row * cols + col, inks, colors),
    tileW,
    tileH,
  };
}

// ---- Export rendering ----
let exporting = false;
let offline = false;
let easeLevels = false;
const MAX_EXPORT_FRAMES = 1800;
const outlineCache = new Map();

const exportSize = (longSide) => pixelSize(longSide, frame.width / frame.height);

function assertReady() {
  if (!renderer?.ready) throw new Error("Nothing to export yet");
  if (recording.value) throw new Error("Wait for the current recording to finish");
}

function withExportSize(size, fn) {
  const saved = frame;
  exporting = true;
  const restore = () => {
    frame = saved;
    sizeCanvas();
    atlasDirty = true;
    exporting = false;
    drawNow();
  };
  let result;
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    frame = { ...frame, density: size.width / frame.width, bleed: 0 };
    atlasDirty = true;
    const [bufferW, bufferH] = renderer.bufferSize();
    if (bufferW !== size.width || bufferH !== size.height) {
      throw new Error("This size is too big for this device: try HD");
    }
    result = fn();
  } catch (e) {
    restore();
    throw e;
  }
  if (result instanceof Promise) return result.finally(restore);
  restore();
  return result;
}

function transparentCopy() {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const image = ctx.getImageData(0, 0, copy.width, copy.height);
  keyOutBlack(image.data);
  ctx.putImageData(image, 0, 0);
  return copy;
}

// Must run in the same task as the draw (toBlob copies the pixels at once).
const canvasPng = (transparent) =>
  new Promise((resolve, reject) =>
    (transparent ? transparentCopy() : canvas).toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
      "image/png",
    ),
  );

// Stills stay synchronous: share sheets and the clipboard need the tap.
function exportStill({ format, longSide, transparent }) {
  assertReady();
  const size = exportSize(longSide);
  const blob = withExportSize(size, () => {
    drawNow();
    if (format === "jpg") return dataUrlToBlob(canvas.toDataURL("image/jpeg", 0.92));
    return dataUrlToBlob((transparent ? transparentCopy() : canvas).toDataURL("image/png"));
  });
  return { blob, ...size };
}

async function prepareSvg() {
  const key = props.charSet;
  if (!outlineCache.has(key)) outlineCache.set(key, await loadOutlines(Array.from(key)));
}

function exportSvg({ transparent }) {
  assertReady();
  drawNow();
  const svg = buildSvg({
    ...currentLines(),
    outlines: outlineCache.get(props.charSet) ?? new Map(),
    unit: OUTLINE_UNIT,
    order: glyphChars,
    background: transparent ? null : CANVAS_COLOR,
  });
  return {
    blob: new Blob([svg], { type: "image/svg+xml" }),
    width: frame.width,
    height: frame.height,
  };
}

function exportTxt() {
  assertReady();
  drawNow();
  const { cols, rows } = grid();
  return { text: currentLines().lines.join("\n"), width: cols, height: rows };
}

function clipPlan(fps) {
  if (mediaKind.value === "video" && isVideo()) {
    return { frames: Math.max(1, Math.floor(sourceMedia.duration * fps)), video: sourceMedia };
  }
  return { frames: Math.round(MOTION_LOOP_SECONDS * fps), video: null };
}

async function seekTo(video, time) {
  video.currentTime = Math.min(time, Math.max(0, video.duration - 0.001));
  // Some browsers skip "seeked" when the time doesn't change: don't wait forever.
  const event = await Promise.race([once(video, "seeked", "emptied"), wait(3000)]);
  if (event?.type === "emptied" || video !== sourceMedia) {
    throw new Error("The video changed during the export");
  }
}

async function runOffline({ longSide, fps, signal }, body) {
  assertReady();
  const size = exportSize(longSide);
  const plan = clipPlan(fps);
  if (plan.frames > MAX_EXPORT_FRAMES) {
    throw new Error(
      `Too long to export: up to ${Math.floor(MAX_EXPORT_FRAMES / fps)} s at ${fps} fps`,
    );
  }
  const video = plan.video;
  const resume = video && { time: video.currentTime, playing: videoPlaying() };

  recording.value = true;
  recordingKind.value = "export";
  recordingMotion = true;
  offline = true;
  cancelAnimationFrame(loopFrame);
  cancelAnimationFrame(pendingFrame);
  loopFrame = pendingFrame = null;
  if (video) {
    video.pause();
    video.loop = false;
  }

  const drawFrame = async (i) => {
    if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
    const time = i / fps;
    if (video) {
      await seekTo(video, time);
      easeLevels = i > 0;
      paintSource();
      frameDirty = false;
    }
    drawNow((time % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS);
  };

  try {
    return await withExportSize(size, () => body({ size, plan, drawFrame }));
  } finally {
    easeLevels = false;
    recordingMotion = null;
    offline = false;
    if (video && video === sourceMedia) {
      video.loop = true;
      video.currentTime = resume.time;
      if (resume.playing) video.play().catch(() => {});
    }
    endRecording();
    requestDraw();
  }
}

async function exportFrames({ longSide, fps, transparent, onProgress, signal }) {
  const files = [];
  const { size, frames } = await runOffline(
    { longSide, fps, signal },
    async ({ size, plan, drawFrame }) => {
      for (let i = 0; i < plan.frames; i++) {
        await drawFrame(i);
        const png = await canvasPng(transparent);
        files.push({
          name: `frame_${String(i + 1).padStart(4, "0")}.png`,
          data: new Uint8Array(await png.arrayBuffer()),
        });
        onProgress?.((i + 1) / plan.frames);
      }
      return { size, frames: plan.frames };
    },
  );
  return { blob: createZip(files), ...size, frames };
}

async function exportVideo({ longSide, fps, onProgress, signal }) {
  assertReady();
  const size = exportSize(longSide);
  const config = await videoConfig(size.width, size.height, fps);
  if (!config) return recordRealtime({ longSide, fps, onProgress, signal });
  const blob = await runOffline({ longSide, fps, signal }, ({ plan, drawFrame }) =>
    encodeMp4({ canvas, config, fps, frames: plan.frames, drawFrame, onProgress, signal }),
  );
  return { blob, ext: "mp4", ...size };
}

async function exportInfo(fps) {
  const hd = exportSize(EXPORT_SIZES.hd);
  const k4 = exportSize(EXPORT_SIZES.k4);
  const maxSide = renderer?.maxSize() ?? 4096;
  const fits4k = Math.max(k4.width, k4.height) <= maxSide;
  const { cols, rows } = grid();
  return {
    ready: !!renderer?.ready,
    mediaKind: mediaKind.value,
    frame: { width: frame.width, height: frame.height },
    grid: { cols, rows },
    sizes: { hd, k4 },
    fits4k,
    video4k: fits4k && !!(await videoConfig(k4.width, k4.height, fps)),
    frames: mediaKind.value === "webcam" ? 0 : clipPlan(fps).frames,
  };
}

// ---- Real-time video (MediaRecorder): fallback and webcam ----
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Starts recording the canvas. `done` resolves to the finished file once
// recorder.stop() is called. Null when recording isn't possible here.
function startRecorder(kind, fps) {
  if (recording.value || !renderer?.ready || !canvas.captureStream || !window.MediaRecorder) {
    return null;
  }
  const mimeType = VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return null;

  const stream = canvas.captureStream(fps);
  let recorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: videoBitrate(canvas.width, canvas.height, fps),
    });
  } catch (e) {
    stream.getTracks().forEach((track) => track.stop());
    console.error("Video recording error:", e);
    return null;
  }
  const chunks = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const type = mimeType.split(";")[0];
  const done = once(recorder, "stop").then(() => {
    stream.getTracks().forEach((track) => track.stop());
    return { blob: new Blob(chunks, { type }), ext: type === "video/mp4" ? "mp4" : "webm" };
  });
  recording.value = true;
  recordingKind.value = kind;
  return { recorder, done };
}

function endRecording() {
  recording.value = false;
  recordingKind.value = null;
  progress.value = 0;
  syncLoop();
}

const NO_RECORDER = "Video export isn't supported in this browser";

function recordRealtime({ longSide, fps, onProgress, signal }) {
  const size = exportSize(longSide);
  return withExportSize(size, async () => {
    const file =
      mediaKind.value === "video"
        ? await recordWholeVideo(fps, onProgress, signal)
        : await recordLoop(fps, onProgress, signal);
    return { ...file, ...size };
  });
}

// Image: one full motion loop, so the clip repeats seamlessly.
async function recordLoop(fps, onProgress, signal) {
  const rec = startRecorder("loop", fps);
  if (!rec) throw new Error(NO_RECORDER);
  const started = performance.now();
  const timer = setInterval(
    () => onProgress?.(Math.min(1, (performance.now() - started) / (MOTION_LOOP_SECONDS * 1000))),
    100,
  );
  try {
    // A video always moves: motion is forced on while it records.
    recordingMotion = true;
    rec.recorder.start();
    // Restart the loop as the recorder starts, so the clip is exactly one loop.
    cancelAnimationFrame(loopFrame);
    loopFrame = null;
    syncLoop();
    await Promise.race([
      wait(MOTION_LOOP_SECONDS * 1000),
      signal ? once(signal, "abort") : new Promise(() => {}),
    ]);
    rec.recorder.stop();
    const file = await rec.done;
    if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
    return file;
  } finally {
    clearInterval(timer);
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    recordingMotion = null;
    endRecording();
  }
}

// Video file: the whole video, start to end, in real time.
async function recordWholeVideo(fps, onProgress, signal) {
  const video = sourceMedia;
  const wasPlaying = videoPlaying();
  const rec = startRecorder("file", fps);
  if (!rec) throw new Error(NO_RECORDER);
  const onTime = () => {
    progress.value = video.duration ? video.currentTime / video.duration : 0;
    onProgress?.(progress.value);
  };
  try {
    video.pause();
    video.loop = false;
    if (video.currentTime !== 0) {
      video.currentTime = 0;
      await once(video, "seeked", "emptied");
    }
    video.addEventListener("timeupdate", onTime);
    rec.recorder.start();
    await video.play();
    syncLoop(); // keep drawing while it plays
    // "emptied": the source was replaced mid-recording; keep what we have.
    await Promise.race([
      once(video, "ended", "emptied"),
      signal ? once(signal, "abort") : new Promise(() => {}),
    ]);
    rec.recorder.stop();
    const file = await rec.done;
    if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
    return file;
  } finally {
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    video.removeEventListener("timeupdate", onTime);
    video.loop = true;
    if (video === sourceMedia && wasPlaying) video.play().catch(() => {});
    endRecording();
  }
}

function startLiveRecording({ longSide, fps }) {
  assertReady();
  const size = exportSize(longSide);
  return withExportSize(size, () => {
    const rec = startRecorder("live", fps);
    if (!rec) throw new Error(NO_RECORDER);
    liveRecorder = rec;
    rec.recorder.start();
    syncLoop();
    // The canvas size is restored once Stop saves the file.
    return rec.done
      .then((file) =>
        saveFile(file.blob, exportName({ format: props.format, ...size, ext: file.ext })),
      )
      .catch((e) => console.error("Video recording error:", e))
      .finally(() => {
        liveRecorder = null;
        endRecording();
      });
  });
}

function stopLiveRecording() {
  if (liveRecorder?.recorder.state === "recording") liveRecorder.recorder.stop();
}

defineExpose({
  recording,
  recordingKind,
  progress,
  mediaKind,
  playing,
  aspect,
  togglePlay,
  stopRecording: stopLiveRecording,
  exporter: {
    info: exportInfo,
    still: exportStill,
    prepareSvg,
    svg: exportSvg,
    txt: exportTxt,
    frames: exportFrames,
    video: exportVideo,
    startLive: startLiveRecording,
  },
});

// ---- 3D: drag to tilt (only unzoomed, one finger; pinch stays zoom) ----
let tiltPointer = null;
let pointerCount = 0;
const clampTilt = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));

function onTiltDown(event) {
  pointerCount++;
  tiltPointer =
    pointerCount === 1 && props.relief && zoom.value <= 1
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : null;
}

function onTiltMove(event) {
  if (!tiltPointer || event.pointerId !== tiltPointer.id) return;
  tilt.yaw = clampTilt(tilt.yaw + (event.clientX - tiltPointer.x) * TILT_PER_PX);
  tilt.pitch = clampTilt(tilt.pitch + (event.clientY - tiltPointer.y) * TILT_PER_PX);
  tiltPointer.x = event.clientX;
  tiltPointer.y = event.clientY;
  requestDraw(); // with Motion off nothing else redraws
}

function onTiltUp() {
  pointerCount = Math.max(0, pointerCount - 1);
  tiltPointer = null;
}

const onContextLost = (event) => event.preventDefault(); // allows a restore
const onContextRestored = () => initRenderer();

onMounted(async () => {
  canvas = document.createElement("canvas");
  // Fixed internal size (so exports are identical everywhere); CSS only scales
  // how big it looks.
  canvas.width = frame.width * frame.density;
  canvas.height = frame.height * frame.density;
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  viewport.value.appendChild(canvas);

  const vp = viewport.value;
  vp.addEventListener("pointerdown", onTiltDown);
  vp.addEventListener("pointermove", onTiltMove);
  vp.addEventListener("pointerup", onTiltUp);
  vp.addEventListener("pointercancel", onTiltUp);

  sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = frame.width;
  sourceCanvas.height = frame.height;
  sourceCtx = sourceCanvas.getContext("2d");
  sourceCtx.imageSmoothingQuality = "high";
  const statsCanvas = document.createElement("canvas");
  statsCanvas.width = STATS_W;
  statsCanvas.height = STATS_H;
  statsCtx = statsCanvas.getContext("2d", { willReadFrequently: true });

  resizeObserver = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    containerSize = { width, height };
    syncFrame();
  });
  resizeObserver.observe(canvasContainer.value);

  initRenderer();
  loadSource(props.source);
  syncLoop();

  fontFamily = await loadGlyphFont();
  atlasDirty = true;
  requestDraw();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  cancelAnimationFrame(pendingFrame);
  cancelAnimationFrame(loopFrame);
  pendingFrame = loopFrame = null;
  const vp = viewport.value;
  vp?.removeEventListener("pointerdown", onTiltDown);
  vp?.removeEventListener("pointermove", onTiltMove);
  vp?.removeEventListener("pointerup", onTiltUp);
  vp?.removeEventListener("pointercancel", onTiltUp);
  canvas?.removeEventListener("webglcontextlost", onContextLost);
  canvas?.removeEventListener("webglcontextrestored", onContextRestored);
  loadToken++;
  stopLiveRecording();
  releaseVideo();
  renderer?.destroy();
  renderer = canvas = sourceCanvas = sourceCtx = statsCtx = sourceMedia = null;
});

watch(() => props.source, loadSource);
watch(() => props.stretch, buildSource);
// Full screen is synced by the resize observer; this releases a held frame.
watch(recording, syncFrame);
watch(() => props.format, syncFrame);
watch(() => zoom.value === 1, syncFrame);
watch(
  () => props.motion,
  () => {
    if (!recording.value) syncLoop(); // a recording restores the right state when it ends
    requestDraw();
  },
);
watch(
  () => props.relief,
  () => {
    if (!props.relief) tilt.yaw = tilt.pitch = 0;
    syncFrame();
    requestDraw();
  },
);
watch(
  () => [props.charSet, props.charSize],
  () => {
    atlasDirty = true;
    requestDraw();
  },
);
watch(
  () => [
    props.contrast,
    props.blackPoint,
    props.invert,
    props.glitch,
    props.depth,
    props.scale,
    props.color,
  ],
  requestDraw,
);
</script>

<template>
  <div ref="canvasContainer" class="canvas-container">
    <!-- The WebGL canvas goes in here; it clips the canvas while zoomed. -->
    <div
      ref="viewport"
      class="viewport"
      :class="{ zoomed: zoom > 1, bleed: bleeding }"
      :style="bleeding ? { aspectRatio: frameRatio, '--bleed': BLEED } : null"
    ></div>
  </div>
</template>

<style scoped>
/* Mobile (base): the canvas runs edge to edge, nothing around it. */
.canvas-container {
  width: 100%;
  background-color: var(--color-canvas);
}

/* The playing source video: in the DOM so every browser decodes it, never seen. */
.canvas-container :deep(.source-video) {
  position: fixed;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.viewport {
  overflow: hidden;
  /* Pinch, pan and 3D tilt are handled in JS. */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

@media (hover: hover) and (pointer: fine) {
  .viewport {
    cursor: zoom-in;
  }
  .viewport.zoomed {
    cursor: grab;
  }
  .viewport.zoomed:active {
    cursor: grabbing;
  }
}

/* Scales the fixed-size canvas to its container (its 4:3 ratio sets the height). */
.viewport :deep(canvas) {
  display: block;
  width: 100% !important;
  height: auto !important;
  will-change: transform;
}

.viewport.bleed {
  position: relative;
  overflow: visible;
}

.viewport.bleed :deep(canvas) {
  position: absolute;
  top: calc(var(--bleed) * -100%);
  left: calc(var(--bleed) * -100%);
  width: calc((1 + 2 * var(--bleed)) * 100%) !important;
  height: calc((1 + 2 * var(--bleed)) * 100%) !important;
  pointer-events: none;
}

/* Side panels (landscape phone, desktop): the framed canvas. */
@media (orientation: landscape) and (max-height: 599px),
  (min-width: 900px) and (min-height: 600px) {
  .canvas-container {
    border: 1px solid var(--color-muted);
    padding: 0.5rem;
  }
}
</style>
