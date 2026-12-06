<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  ACCENT_COLOR,
  CANVAS_COLOR,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CHARSETS,
  DEFAULT_SETTINGS,
  EXPORT_SIZES,
  FORMATS,
  MOTION_LOOP_SECONDS,
  PIXEL_DENSITY,
  VIDEO_TYPES,
} from "@/constants";
import { buildSvg, cellsToGrid, computeGrid, fitRect } from "@/utils/ascii";
import { once, untilAborted, wait } from "@/utils/async";
import { frameSize, growFrame } from "@/utils/frame";
import { exportName, pixelSize } from "@/utils/exportName";
import { createZip } from "@/utils/zip";
import { dataUrlToBlob, saveFile } from "@/utils/download";
import { usePinchZoom } from "@/composables/usePinchZoom";
import { loadOutlines, OUTLINE_UNIT } from "@/render/svgOutlines";
import { encodeMp4, videoBitrate, videoConfig } from "@/render/videoExport";
import { MAX_GLYPHS, createAsciiRenderer } from "@/render/asciiRenderer";
import { IDENTITY, reliefCamera } from "@/render/camera";
import { FALLBACK_FONT, buildGlyphAtlas, loadGlyphFont, measureGlyphs } from "@/render/glyphAtlas";
import { computeLevels, keyOutBlack, smoothLevels, sortByCoverage } from "@/render/tone";
import {
  HAS_FRAME_CALLBACK,
  createVideo,
  isVideo,
  loadImage,
  mediaSize,
  releaseVideo,
} from "@/render/media";

const props = defineProps({
  // { kind: "image" | "video", url } | { kind: "webcam", stream, mirrored }
  source: { type: Object, default: null },
  contrast: { type: Number, default: DEFAULT_SETTINGS.contrast },
  blackPoint: { type: Number, default: DEFAULT_SETTINGS.blackPoint },
  invert: { type: Boolean, default: DEFAULT_SETTINGS.invert },
  stretch: { type: Boolean, default: DEFAULT_SETTINGS.stretch },
  charSize: { type: Number, default: DEFAULT_SETTINGS.charSize },
  charSet: { type: String, default: DEFAULT_SETTINGS.charSet },
  glitch: { type: Number, default: DEFAULT_SETTINGS.glitch },
  scale: { type: Boolean, default: DEFAULT_SETTINGS.scale },
  color: { type: Boolean, default: DEFAULT_SETTINGS.color },
  relief: { type: Boolean, default: DEFAULT_SETTINGS.relief },
  depth: { type: Number, default: DEFAULT_SETTINGS.depth },
  motion: { type: Boolean, default: DEFAULT_SETTINGS.motion },
  format: { type: String, default: DEFAULT_SETTINGS.format },
  fullscreen: { type: Boolean, default: false },
});
const emit = defineEmits(["exit-fullscreen"]);

const canvasContainer = ref(null);
const viewport = ref(null);
const recording = ref(false);
// "loop" | "file" | "live" | "export"
const recordingKind = ref(null);
const progress = ref(0);
const mediaKind = ref(null);
const playing = ref(false);
const error = ref("");
const fontFailed = ref(false);
const aspect = ref(CANVAS_WIDTH / CANVAS_HEIGHT);

const { scale: zoom, reset: resetZoom } = usePinchZoom(viewport, {
  onDoubleTap: () => {
    if (!props.fullscreen) return false;
    emit("exit-fullscreen");
    return true;
  },
});

// Relief lift at Depth 100, in half image heights.
const DEPTH_MAX = 4.5;
const BREATH = 0.25;
const TILT_PER_PX = 0.006;
const MAX_TILT = 0.9;
// Share of the ink range left empty at Black point 100.
const BLACK_POINT_MAX = 0.9;
const STATS_W = 80;
const STATS_H = 60;
const LEVELS_EASE = 0.15;
const LEVELS_INTERVAL_MS = 100;
const MAX_CANVAS_SIDE = 4096;
const MAX_EXPORT_FRAMES = 1800;
const ACCENT_RGB = [1, 3, 5].map((i) => parseInt(ACCENT_COLOR.slice(i, i + 2), 16) / 255);
const NO_RECORDER = "Video export isn't supported in this browser";

let canvas = null;
let renderer = null;
let fontFamily = null;
let sourceMedia = null;
let mirrored = false;
let sourceCanvas = null;
let sourceCtx = null;
let statsCtx = null;
let scratchCanvas = null;
let levels = { lo: 0, hi: 1 };
let levelsTarget = levels;
let levelsAt = -Infinity;
let glyphChars = [];
let dithered = false;
let glyphStyles = new Int32Array(1);
let frameDirty = false;
let loadToken = 0;
let liveRecorder = null;
let seed = 0;
let atlasDirty = true;
let pendingFrame = null;
let loopFrame = null;
let loopStart = 0;
// Motion forced on while a recording or export runs.
let recordingMotion = null;
let exporting = false;
let offline = false;
let easeLevels = false;
const outlineCache = new Map();
const tilt = { yaw: 0, pitch: 0 };

let frame = { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, density: PIXEL_DENSITY };
let containerSize = { width: 0, height: 0 };
let resizeObserver = null;

const activeMotion = () => recordingMotion ?? props.motion;
const grid = () => computeGrid(frame.width, frame.height, props.charSize);
const sourceIsVideo = () => isVideo(sourceMedia);
const videoPlaying = () => sourceIsVideo() && !sourceMedia.paused && !sourceMedia.ended;

function formatFrame() {
  const format = FORMATS.find((f) => f.value === props.format) ?? FORMATS[0];
  let ratio = format.ratio;
  if (ratio === null && sourceMedia) {
    const [w, h] = mediaSize(sourceMedia);
    ratio = w && h ? w / h : null;
  }
  return frameSize(ratio, CANVAS_WIDTH, CANVAS_HEIGHT);
}

const capDensity = (density, { width, height }) =>
  Math.round(Math.min(density, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height) * 100) / 100;

// From the window, not the container, so moving the drawer never reallocates
// the canvas; in half steps so small changes don't either.
function previewDensity({ width, height }) {
  const shown = Math.min(window.innerWidth, (window.innerHeight * width) / height);
  const density = Math.ceil((2 * (window.devicePixelRatio || 1) * shown) / width) / 2;
  return Math.max(1, Math.min(PIXEL_DENSITY, density));
}

function targetFrame(base) {
  const { width: cw, height: ch } = containerSize;
  if (!props.fullscreen || !cw || !ch)
    return { ...base, density: capDensity(previewDensity(base), base) };
  const grown = growFrame(base, cw / ch);
  const screenDensity = (cw * (window.devicePixelRatio || 1)) / grown.width;
  return { ...grown, density: capDensity(screenDensity, grown) };
}

const sizeCanvas = () => {
  canvas.width = Math.round(frame.width * frame.density);
  canvas.height = Math.round(frame.height * frame.density);
};

// Recordings and exports keep the canvas size they started with.
function syncFrame() {
  if (!canvas || recording.value || exporting) return;
  const base = formatFrame();
  aspect.value = base.width / base.height;
  const next = targetFrame(base);
  if (
    next.width === frame.width &&
    next.height === frame.height &&
    next.density === frame.density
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
  const charset = CHARSETS.find((c) => c.value === props.charSet) ?? {};
  const accent = charset.accent ?? "";
  const tile = charset.tile ?? "";
  const { chars, coverages } = measureGlyphs(props.charSet, fontFamily);
  // A cut-out glyph inks the rest of its tile.
  const inks = coverages.map((c, i) => (tile.includes(chars[i]) ? 1 - c : c));
  const sorted = sortByCoverage(chars.slice(0, MAX_GLYPHS), inks.slice(0, MAX_GLYPHS));
  glyphChars = sorted.chars;
  glyphStyles = Int32Array.from(glyphChars, (c) =>
    tile.includes(c) ? 2 : accent.includes(c) ? 1 : 0,
  );
  // The tile row must fit the GPU's texture limit (big characters at 4K).
  const naturalTile = Math.ceil(canvas.width / cols);
  const tilePx = Math.min(naturalTile, Math.floor(renderer.maxSize() / glyphChars.length));
  dithered = !!charset.dither;
  const fontPx = props.charSize * frame.density * (tilePx / naturalTile);
  const atlas = buildGlyphAtlas(glyphChars, tilePx, fontPx, fontFamily);
  renderer.setAtlas(atlas, glyphChars.length, tilePx, sorted.coverage);
  atlasDirty = false;
}

function drawNow(phase = null) {
  if (!renderer) return;
  if (sourceIsVideo() && (frameDirty || !HAS_FRAME_CALLBACK)) {
    paintSource();
    frameDirty = false;
  }
  const { cols, rows } = grid();
  ensureAtlas(cols);
  if (!renderer.ready) return;

  const moving = phase !== null || activeMotion();
  const elapsed = (performance.now() - loopStart) / 1000;
  phase ??= moving ? (elapsed % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS : 0;
  // Full depth at the loop's start, easing off mid-loop.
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
    styles: glyphStyles,
    accentColor: ACCENT_RGB,
    invert: props.invert,
    strength: props.glitch / 100,
    seed,
    phase,
    live: moving,
    viewProj: props.relief
      ? reliefCamera(tilt.pitch, tilt.yaw, frame.width / frame.height)
      : IDENTITY,
    depth: props.relief ? (props.depth / 100) * DEPTH_MAX * breath : 0,
  });
}

function requestDraw() {
  if (!canvas || offline || loopFrame !== null || pendingFrame !== null) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = null;
    drawNow();
  });
}

function tick() {
  loopFrame = requestAnimationFrame(tick);
  drawNow();
}

// A loop only while the picture changes by itself; new video frames otherwise
// request their own draw (watchFrames).
function syncLoop() {
  if (!canvas || offline) return;
  const moving = activeMotion() || (videoPlaying() && !HAS_FRAME_CALLBACK);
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

function initRenderer() {
  try {
    renderer = createAsciiRenderer(canvas);
  } catch (e) {
    renderer = null;
    console.error(e);
    error.value = "This browser can't render the preview (WebGL2 needed)";
    return;
  }
  atlasDirty = true;
  paintSource();
  requestDraw();
}

// The source at sampling size; the bands left around a fit stay transparent,
// so they render no glyphs.
function paintSource() {
  if (!sourceMedia || !sourceCtx) return;
  const [w, h] = mediaSize(sourceMedia);
  if (!w || !h) return;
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

// Measuring reads pixels back from the GPU: a playing video measures a few
// times a second and eases toward the result.
function updateLevels() {
  const live = videoPlaying();
  const now = performance.now();
  if (!live || now - levelsAt >= LEVELS_INTERVAL_MS) {
    statsCtx.clearRect(0, 0, STATS_W, STATS_H);
    statsCtx.drawImage(sourceCanvas, 0, 0, STATS_W, STATS_H);
    levelsTarget = computeLevels(statsCtx.getImageData(0, 0, STATS_W, STATS_H).data);
    levelsAt = now;
  }
  levels = smoothLevels(levels, levelsTarget, live || easeLevels ? LEVELS_EASE : 1);
}

function repaint() {
  paintSource();
  requestDraw();
}

function watchFrames(video) {
  if (!HAS_FRAME_CALLBACK) return;
  const onFrame = () => {
    if (video !== sourceMedia) return;
    frameDirty = true;
    requestDraw();
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}

const onPlayState = () => {
  playing.value = videoPlaying();
  if (!recording.value) syncLoop();
};

function dropVideo() {
  if (!sourceIsVideo()) return;
  sourceMedia.removeEventListener("play", onPlayState);
  sourceMedia.removeEventListener("pause", onPlayState);
  sourceMedia.removeEventListener("resize", syncFrame);
  releaseVideo(sourceMedia);
}

async function loadSource(src) {
  const token = ++loadToken;
  stopLiveRecording();
  if (!src) return;
  try {
    const media =
      src.kind === "image"
        ? await loadImage(src.url)
        : await createVideo(src, canvasContainer.value);
    if (!canvas || token !== loadToken) {
      if (isVideo(media)) releaseVideo(media);
      return;
    }
    dropVideo();
    sourceMedia = media;
    if (renderer) error.value = "";
    mirrored = src.kind === "webcam" && src.mirrored;
    mediaKind.value = src.kind;
    seed = Math.floor(Math.random() * 2 ** 32);
    resetZoom();
    syncFrame();
    if (isVideo(media)) {
      media.addEventListener("play", onPlayState);
      media.addEventListener("pause", onPlayState);
      media.addEventListener("resize", syncFrame);
      watchFrames(media);
      frameDirty = true;
      await media.play().catch(() => {}); // autoplay refused: the play button starts it
      onPlayState();
    } else {
      playing.value = false;
      syncLoop();
    }
    repaint();
  } catch (e) {
    console.error("Source load error:", e);
    if (token === loadToken) error.value = "Couldn't open this file";
  }
}

function togglePlay() {
  if (mediaKind.value !== "video" || recording.value) return;
  if (sourceMedia.paused) sourceMedia.play().catch(() => {});
  else sourceMedia.pause();
}

const exportSize = (longSide) => pixelSize(longSide, frame.width / frame.height);

function assertReady() {
  if (!renderer?.ready) throw new Error("Nothing to export yet");
  if (recording.value) throw new Error("Wait for the current recording to finish");
}

function withExportSize(size, fn) {
  const saved = frame;
  exporting = true;
  const restore = () => {
    exporting = false;
    if (!canvas) return;
    frame = saved;
    sizeCanvas();
    atlasDirty = true;
    drawNow();
    syncFrame();
  };
  let result;
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    frame = { ...frame, density: size.width / frame.width };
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
  scratchCanvas ??= document.createElement("canvas");
  scratchCanvas.width = canvas.width;
  scratchCanvas.height = canvas.height;
  const ctx = scratchCanvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  keyOutBlack(image.data);
  ctx.putImageData(image, 0, 0);
  return scratchCanvas;
}

// Must run in the same task as the draw: toBlob copies the pixels at once.
const canvasPng = (transparent) =>
  new Promise((resolve, reject) =>
    (transparent ? transparentCopy() : canvas).toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
      "image/png",
    ),
  );

// Synchronous: share sheets and the clipboard need the tap's user activation.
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

const readGrid = () => cellsToGrid(renderer.readCells(), glyphChars, props);

async function prepareSvg() {
  if (fontFailed.value) return;
  const key = props.charSet;
  if (!outlineCache.has(key)) outlineCache.set(key, await loadOutlines(Array.from(key)));
}

function exportSvg({ transparent }) {
  assertReady();
  drawNow();
  const { tileW, tileH } = grid();
  const svg = buildSvg({
    ...readGrid(),
    width: frame.width,
    height: frame.height,
    charSize: props.charSize,
    tileW,
    tileH,
    accent: {
      chars: new Set(glyphChars.filter((_, i) => glyphStyles[i] === 1)),
      color: ACCENT_COLOR,
    },
    tile: {
      chars: new Set(glyphChars.filter((_, i) => glyphStyles[i] === 2)),
      color: ACCENT_COLOR,
      ink: CANVAS_COLOR,
    },
    outlines: (!fontFailed.value && outlineCache.get(props.charSet)) || new Map(),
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
  return { text: readGrid().lines.join("\n"), width: cols, height: rows };
}

function clipPlan(fps) {
  if (mediaKind.value === "video" && sourceIsVideo()) {
    const { duration } = sourceMedia;
    const frames = Number.isFinite(duration) ? Math.max(1, Math.floor(duration * fps)) : 0;
    return { frames, video: sourceMedia };
  }
  return { frames: Math.round(MOTION_LOOP_SECONDS * fps), video: null };
}

async function seekTo(video, time) {
  video.currentTime = Math.min(time, Math.max(0, video.duration - 0.001));
  // Some browsers skip "seeked" when the time doesn't change.
  const event = await Promise.race([once(video, "seeked", "emptied"), wait(3000)]);
  if (event?.type === "emptied" || video !== sourceMedia) {
    throw new Error("The video changed during the export");
  }
}

// Frame-by-frame rendering, decoupled from real time.
async function runOffline({ longSide, fps, signal }, body) {
  assertReady();
  const size = exportSize(longSide);
  const plan = clipPlan(fps);
  if (!plan.frames) throw new Error("Can't read this video's length");
  if (plan.frames > MAX_EXPORT_FRAMES) {
    throw new Error(
      `Too long to export: up to ${Math.floor(MAX_EXPORT_FRAMES / fps)} s at ${fps} fps`,
    );
  }
  const video = plan.video;
  const resume = video && { time: video.currentTime, playing: videoPlaying() };

  recording.value = true;
  recordingKind.value = "export";
  if (!video) recordingMotion = true;
  offline = true;
  cancelAnimationFrame(loopFrame);
  cancelAnimationFrame(pendingFrame);
  loopFrame = pendingFrame = null;
  if (video) {
    video.pause();
    video.loop = false;
  }

  const drawFrame = async (i) => {
    signal?.throwIfAborted();
    const time = i / fps;
    if (video) {
      await seekTo(video, time);
      easeLevels = i > 0;
      paintSource();
      frameDirty = false;
    }
    drawNow(activeMotion() ? (time % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS : null);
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
  const maxSide = renderer?.maxSize() ?? MAX_CANVAS_SIDE;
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

// MediaRecorder on the canvas: the fallback without WebCodecs, and the webcam.
// `done` resolves to the file once recorder.stop() is called.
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

async function finishRecording(rec, signal) {
  rec.recorder.stop();
  const file = await rec.done;
  signal?.throwIfAborted();
  return file;
}

async function recordLoop(fps, onProgress, signal) {
  const rec = startRecorder("loop", fps);
  if (!rec) throw new Error(NO_RECORDER);
  const started = performance.now();
  const timer = setInterval(
    () => onProgress?.(Math.min(1, (performance.now() - started) / (MOTION_LOOP_SECONDS * 1000))),
    100,
  );
  try {
    recordingMotion = true;
    rec.recorder.start();
    // Restarts the loop with the recorder, so the clip is exactly one loop.
    cancelAnimationFrame(loopFrame);
    loopFrame = null;
    syncLoop();
    await Promise.race([wait(MOTION_LOOP_SECONDS * 1000), untilAborted(signal)]);
    return await finishRecording(rec, signal);
  } finally {
    clearInterval(timer);
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    recordingMotion = null;
    endRecording();
  }
}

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
    syncLoop();
    // "emptied": the source was replaced mid-recording; keep what we have.
    await Promise.race([once(video, "ended", "emptied"), untilAborted(signal)]);
    return await finishRecording(rec, signal);
  } finally {
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    video.removeEventListener("timeupdate", onTime);
    video.loop = true;
    if (video === sourceMedia && wasPlaying) video.play().catch(() => {});
    endRecording();
  }
}

// The canvas keeps the export size until Stop saves the file.
function startLiveRecording({ longSide, fps }) {
  assertReady();
  const size = exportSize(longSide);
  return withExportSize(size, () => {
    const rec = startRecorder("live", fps);
    if (!rec) throw new Error(NO_RECORDER);
    liveRecorder = rec;
    rec.recorder.start();
    syncLoop();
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
  error: computed(
    () => error.value || (fontFailed.value ? "The font didn't load: reload the page" : ""),
  ),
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

// Drag to tilt the relief: one finger, unzoomed (pinch stays zoom).
let tiltPointer = null;
const clampTilt = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));

function onTiltDown(event) {
  tiltPointer =
    event.isPrimary && event.button === 0 && props.relief && zoom.value <= 1
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : null;
}

function onTiltMove(event) {
  if (!tiltPointer || event.pointerId !== tiltPointer.id) return;
  tilt.yaw = clampTilt(tilt.yaw + (event.clientX - tiltPointer.x) * TILT_PER_PX);
  tilt.pitch = clampTilt(tilt.pitch + (event.clientY - tiltPointer.y) * TILT_PER_PX);
  tiltPointer.x = event.clientX;
  tiltPointer.y = event.clientY;
  requestDraw();
}

function onTiltUp() {
  tiltPointer = null;
}

const onContextLost = (event) => event.preventDefault(); // allows a restore
const onContextRestored = () => initRenderer();

const TILT_EVENTS = {
  pointerdown: onTiltDown,
  pointermove: onTiltMove,
  pointerup: onTiltUp,
  pointercancel: onTiltUp,
};

onMounted(async () => {
  canvas = document.createElement("canvas");
  frame = targetFrame(formatFrame());
  sizeCanvas();
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  viewport.value.appendChild(canvas);
  Object.entries(TILT_EVENTS).forEach(([name, fn]) => viewport.value.addEventListener(name, fn));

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
  window.addEventListener("resize", syncFrame);

  initRenderer();
  loadSource(props.source);
  syncLoop();

  fontFamily = await loadGlyphFont();
  fontFailed.value = fontFamily === FALLBACK_FONT;
  atlasDirty = true;
  requestDraw();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener("resize", syncFrame);
  cancelAnimationFrame(pendingFrame);
  cancelAnimationFrame(loopFrame);
  pendingFrame = loopFrame = null;
  Object.entries(TILT_EVENTS).forEach(([name, fn]) =>
    viewport.value?.removeEventListener(name, fn),
  );
  canvas?.removeEventListener("webglcontextlost", onContextLost);
  canvas?.removeEventListener("webglcontextrestored", onContextRestored);
  loadToken++;
  stopLiveRecording();
  dropVideo();
  renderer?.destroy();
  renderer = canvas = sourceCanvas = sourceCtx = statsCtx = sourceMedia = null;
});

watch(() => props.source, loadSource);
watch(() => props.stretch, repaint);
watch(recording, syncFrame);
watch(() => props.format, syncFrame);
watch(
  () => props.motion,
  () => {
    if (!recording.value) syncLoop();
    requestDraw();
  },
);
watch(
  () => props.relief,
  () => {
    if (!props.relief) tilt.yaw = tilt.pitch = 0;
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
    <div ref="viewport" class="viewport" :class="{ zoomed: zoom > 1 }"></div>
  </div>
</template>

<style scoped>
.canvas-container {
  width: 100%;
  background-color: var(--color-canvas);
}

/* In the DOM so every browser decodes it, never seen. */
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

.viewport :deep(canvas) {
  display: block;
  width: 100% !important;
  height: auto !important;
  will-change: transform;
}

@media (orientation: landscape) and (max-height: 599px),
  (min-width: 900px) and (min-height: 600px) {
  .canvas-container {
    border: 1px solid var(--color-muted);
    padding: 0.5rem;
  }
}
</style>
