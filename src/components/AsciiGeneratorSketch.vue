<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MOTION_LOOP_SECONDS,
  ACCENT_COLOR,
  CHARSETS,
  FORMATS,
  PIXEL_DENSITY,
  VIDEO_FPS,
  VIDEO_TYPES,
} from "@/constants";
import { buildSvg, computeGrid, fitRect } from "@/utils/ascii";
import { frameSize, growFrame } from "@/utils/frame";
import { dataUrlToBlob, saveFile } from "@/utils/download";
import { usePinchZoom } from "@/composables/usePinchZoom";
import { EMPTY_CELL, MAX_GLYPHS, createAsciiRenderer } from "@/render/asciiRenderer";
import { SCALE_MIN } from "@/render/shaders";
import { IDENTITY, reliefCamera } from "@/render/camera";
import { buildGlyphAtlas, loadGlyphFont, measureGlyphs } from "@/render/glyphAtlas";
import { computeLevels, smoothLevels, sortByCoverage } from "@/render/tone";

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
  // Canvas shape, a FORMATS value ("source": the image's own shape).
  format: { type: String, default: "4:3" },
  // Full screen: the frame takes the screen's shape (see targetFrame).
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
// Width / height of the chosen format's frame (not the full-screen one): the
// page lays the canvas box out with it.
const aspect = ref(CANVAS_WIDTH / CANVAS_HEIGHT);
const viewport = ref(null);
// In full screen a double tap leaves it (the page does it) instead of zooming.
const emit = defineEmits(["exit-fullscreen"]);
const { scale: zoom, reset: resetZoom } = usePinchZoom(viewport, {
  onDoubleTap: () => {
    if (!props.fullscreen) return false;
    emit("exit-fullscreen");
    return true;
  },
});

// 3D relief: lift of the brightest cells at Depth 100 (the image is 2 tall,
// the camera RELIEF_DISTANCE ≈ 6.3 away), and how much the depth eases off at
// the bottom of a breath. It starts untilted, framed like the flat render.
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

// The frame the image is laid out in, in layout px (glyph sizes are relative
// to it), and the canvas pixels per layout px. Normally the format's frame at
// PIXEL_DENSITY, so exports are the same everywhere; full screen grows it.
let frame = { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, density: PIXEL_DENSITY };
// Largest canvas side: within every WebGL2 device's and video encoder's limits.
const MAX_CANVAS_SIDE = 4096;
let containerSize = { width: 0, height: 0 }; // the canvas's box on screen, CSS px
let resizeObserver = null;

const activeMotion = () => recordingMotion ?? props.motion;
const grid = () => computeGrid(frame.width, frame.height, props.charSize);

// Full screen: the screen's shape, grown around the 4:3 frame (wider on a
// landscape screen, taller on a portrait one), so the grid gains columns or
// rows while glyphs keep their size and shape; canvas pixels match the
// screen's. A recording keeps the frame it started with.
// The chosen format's frame; Source follows the loaded media (4:3 until then).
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

function targetFrame() {
  if (recording.value) return frame;
  const base = formatFrame();
  aspect.value = base.width / base.height;
  const { width: cw, height: ch } = containerSize;
  if (!props.fullscreen || !cw || !ch) return { ...base, density: capDensity(PIXEL_DENSITY, base) };
  const grown = growFrame(base, cw / ch);
  const screenDensity = (cw * (window.devicePixelRatio || 1)) / grown.width;
  return { ...grown, density: capDensity(screenDensity, grown) };
}

// Resizes the canvas and the source to the target frame, and redraws at once
// (a resize clears the canvas).
function syncFrame() {
  if (!canvas) return;
  const next = targetFrame();
  if (
    next.width === frame.width &&
    next.height === frame.height &&
    next.density === frame.density
  ) {
    return;
  }
  frame = next;
  canvas.width = Math.round(frame.width * frame.density);
  canvas.height = Math.round(frame.height * frame.density);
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
  // One tile per cell, at the canvas's real pixel size, so glyphs stay crisp.
  const tilePx = Math.ceil(canvas.width / cols);
  // Ordered by measured ink, so tones step evenly whatever the charset order.
  const { chars, coverages } = measureGlyphs(props.charSet, fontFamily);
  const sorted = sortByCoverage(chars.slice(0, MAX_GLYPHS), coverages.slice(0, MAX_GLYPHS));
  glyphChars = sorted.chars;
  const info = CHARSETS.find((c) => c.value === props.charSet) ?? {};
  dithered = !!info.dither;
  accentFrom = glyphChars.length - (info.accent ?? 0);
  const { canvas: atlas, count } = buildGlyphAtlas(
    glyphChars,
    tilePx,
    props.charSize * frame.density,
    fontFamily,
  );
  renderer.setAtlas(atlas, count, tilePx, sorted.coverage);
  atlasDirty = false;
}

function drawNow() {
  if (!renderer) return;
  // Video: upload the newest frame (every frame where we can't tell).
  if (isVideo() && (frameDirty || !HAS_FRAME_CALLBACK)) {
    paintSource();
    frameDirty = false;
  }
  const { cols, rows } = grid();
  ensureAtlas(cols);
  if (!renderer.ready) return;

  const moving = activeMotion();
  const elapsed = (performance.now() - loopStart) / 1000;
  const phase = moving ? (elapsed % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS : 0;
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
    viewProj: props.relief
      ? reliefCamera(tilt.pitch, tilt.yaw, frame.width / frame.height)
      : IDENTITY,
    depth: props.relief ? (props.depth / 100) * DEPTH_MAX * breath : 0,
  });
}

// ---- Frame scheduling: a loop while something moves, one-off redraws otherwise ----
function requestDraw() {
  if (loopFrame !== null || pendingFrame !== null) return;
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
  levels = smoothLevels(levels, next, videoPlaying() ? LEVELS_EASE : 1);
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

// The video's shape changed (a phone camera rotating): Source follows it.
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
    syncFrame(); // Source format: the new media's shape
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

// Must stay synchronous: navigator.share needs the tap's user activation.
// Draws first: the canvas can only be read in the same task as the draw.
function buildExport(format) {
  drawNow();
  switch (format) {
    case "svg":
      return new Blob([buildSvg(currentLines())], { type: "image/svg+xml" });
    case "txt":
      return new Blob([currentLines().lines.join("\n")], { type: "text/plain" });
    case "png":
    case "jpg": {
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      return dataUrlToBlob(canvas.toDataURL(mime, 0.9));
    }
    default:
      return null;
  }
}

function download(format) {
  if (format === "video") return recordVideo();
  if (!renderer?.ready) return;
  const blob = buildExport(format);
  if (blob) saveFile(blob, `ascii-dream.${format}`);
}

// ---- Video export: the canvas recorded with MediaRecorder (no audio) ----
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Starts recording the canvas. `done` resolves to the finished file once
// recorder.stop() is called. Null when recording isn't possible here.
function startRecorder(kind) {
  if (recording.value || !renderer?.ready || !canvas.captureStream || !window.MediaRecorder) {
    return null;
  }
  const mimeType = VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return null;

  const stream = canvas.captureStream(VIDEO_FPS);
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000 });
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
    const ext = type === "video/mp4" ? "mp4" : "webm";
    return { blob: new Blob(chunks, { type }), name: `ascii-dream.${ext}` };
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

// Image: one full motion loop, so the clip repeats seamlessly.
async function recordLoop() {
  const rec = startRecorder("loop");
  if (!rec) return;
  try {
    // A video always moves: motion is forced on while it records.
    recordingMotion = true;
    rec.recorder.start();
    // Restart the loop as the recorder starts, so the clip is exactly one loop.
    cancelAnimationFrame(loopFrame);
    loopFrame = null;
    syncLoop();
    await wait(MOTION_LOOP_SECONDS * 1000);
    rec.recorder.stop();
    const file = await rec.done;
    saveFile(file.blob, file.name);
  } catch (e) {
    console.error("Video recording error:", e);
  } finally {
    recordingMotion = null;
    endRecording();
  }
}

// Video file: the whole video, start to end, in real time.
async function recordWholeVideo() {
  const video = sourceMedia;
  const wasPlaying = videoPlaying();
  const rec = startRecorder("file");
  if (!rec) return;
  const onTime = () => (progress.value = video.duration ? video.currentTime / video.duration : 0);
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
    await once(video, "ended", "emptied");
    rec.recorder.stop();
    const file = await rec.done;
    saveFile(file.blob, file.name);
  } catch (e) {
    console.error("Video recording error:", e);
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
  } finally {
    video.removeEventListener("timeupdate", onTime);
    video.loop = true;
    if (video === sourceMedia && wasPlaying) video.play().catch(() => {});
    endRecording();
  }
}

// Webcam: records until stopRecording() (or the source changes).
function startLiveRecording() {
  const rec = startRecorder("live");
  if (!rec) return;
  liveRecorder = rec;
  rec.recorder.start();
  syncLoop();
  rec.done
    .then((file) => saveFile(file.blob, file.name))
    .catch((e) => console.error("Video recording error:", e))
    .finally(() => {
      liveRecorder = null;
      endRecording();
    });
}

function stopLiveRecording() {
  if (liveRecorder?.recorder.state === "recording") liveRecorder.recorder.stop();
}

function recordVideo() {
  if (mediaKind.value === "webcam") return startLiveRecording();
  if (mediaKind.value === "video") return recordWholeVideo();
  return recordLoop();
}

defineExpose({
  download,
  recording,
  recordingKind,
  progress,
  mediaKind,
  playing,
  aspect,
  togglePlay,
  stopRecording: stopLiveRecording,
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
  // how big it looks. Full screen resizes it (syncFrame).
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
// Entering / leaving full screen resizes the container, so the resize
// observer syncs the frame; a recording ending releases a held one.
watch(recording, syncFrame);
watch(() => props.format, syncFrame);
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
    <div ref="viewport" class="viewport" :class="{ zoomed: zoom > 1 }"></div>
  </div>
</template>

<style scoped>
/* Mobile (base): the canvas runs edge to edge, nothing around it. */
.canvas-container {
  width: 100%;
  background-color: #000;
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

/* Side panels (landscape phone, desktop): the framed canvas. */
@media (orientation: landscape) and (max-height: 599px),
  (min-width: 900px) and (min-height: 600px) {
  .canvas-container {
    border: 1px solid var(--color-muted);
    padding: 0.5rem;
  }
}
</style>
