<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  CANVAS_ASPECT,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MOTION_LOOP_SECONDS,
  PIXEL_DENSITY,
  VIDEO_FPS,
  VIDEO_TYPES,
} from "@/constants";
import { buildSvg, computeGrid } from "@/utils/ascii";
import { dataUrlToBlob, saveFile } from "@/utils/download";
import { usePinchZoom } from "@/composables/usePinchZoom";
import { EMPTY_CELL, createAsciiRenderer } from "@/render/asciiRenderer";
import { IDENTITY, reliefCamera } from "@/render/camera";
import { buildGlyphAtlas, loadGlyphFont } from "@/render/glyphAtlas";

const props = defineProps({
  image: { type: String, default: null },
  brightnessThreshold: { type: Number, required: true },
  invert: { type: Boolean, default: false },
  // true: stretched to fill the canvas; false: the whole image fits in it.
  stretch: { type: Boolean, default: true },
  charSize: { type: Number, default: 10 },
  charSet: { type: String, default: "@%#*+=-:. " },
  glitch: { type: Number, default: 0 },
  // "off" | "glitch" (live glitch) | "relief" (3D)
  motion: { type: String, default: "off" },
});

const canvasContainer = ref(null);
const recording = ref(false);
const viewport = ref(null);
const { scale: zoom, reset: resetZoom } = usePinchZoom(viewport);

// 3D relief: lift of the brightest cells, and the camera's idle sway (radians).
const RELIEF_DEPTH = 0.55;
const RELIEF_PITCH = -0.42;
const SWAY_YAW = 0.38;
const SWAY_PITCH = 0.1;
const TILT_PER_PX = 0.006;
const MAX_TILT = 0.9;

// Not reactive on purpose: GPU and frame state the template never renders.
let canvas = null;
let renderer = null;
let fontFamily = null;
let sourceImage = null; // the decoded image, to redraw it when Stretch changes
let sourceCanvas = null; // the image at sampling size, kept to rebuild a lost context
let seed = 0; // glitch pattern, new for every image
let atlasDirty = true;
let pendingFrame = null; // a one-off redraw (motion off)
let loopFrame = null; // the animation loop (motion on)
let loopStart = 0;
let recordingMotion = null; // motion forced on while a video records
const tilt = { yaw: 0, pitch: 0 };

const activeMotion = () => recordingMotion ?? props.motion;
const grid = () => computeGrid(CANVAS_WIDTH, CANVAS_HEIGHT, props.charSize);

function ensureAtlas(cols) {
  if (!atlasDirty || !fontFamily) return;
  // One tile per cell, at the canvas's real pixel size, so glyphs stay crisp.
  const tilePx = Math.ceil(canvas.width / cols);
  const { canvas: atlas, count } = buildGlyphAtlas(
    props.charSet,
    tilePx,
    props.charSize * PIXEL_DENSITY,
    fontFamily,
  );
  renderer.setAtlas(atlas, count, tilePx);
  atlasDirty = false;
}

function drawNow() {
  if (!renderer) return;
  const { cols, rows } = grid();
  ensureAtlas(cols);
  if (!renderer.ready) return;

  const motion = activeMotion();
  const elapsed = (performance.now() - loopStart) / 1000;
  const phase = motion === "off" ? 0 : (elapsed % MOTION_LOOP_SECONDS) / MOTION_LOOP_SECONDS;
  const relief = motion === "relief";
  const angle = phase * Math.PI * 2;

  renderer.draw({
    cols,
    rows,
    threshold: props.brightnessThreshold || 255,
    invert: props.invert,
    strength: props.glitch / 100,
    seed,
    phase,
    live: motion === "glitch",
    viewProj: relief
      ? reliefCamera(
          RELIEF_PITCH + Math.cos(angle) * SWAY_PITCH + tilt.pitch,
          Math.sin(angle) * SWAY_YAW + tilt.yaw,
          CANVAS_ASPECT,
        )
      : IDENTITY,
    depth: relief ? RELIEF_DEPTH : 0,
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
  const moving = activeMotion() !== "off";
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
  if (sourceCanvas) renderer.setImage(sourceCanvas);
  requestDraw();
}

// Draws the image at sampling size: stretched to fill the canvas, or fitted
// whole and centred, with the bands left around it transparent (no glyphs).
function buildSource() {
  if (!sourceImage) return;
  const source = document.createElement("canvas");
  source.width = CANVAS_WIDTH;
  source.height = CANVAS_HEIGHT;
  const ctx = source.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  if (props.stretch) {
    ctx.drawImage(sourceImage, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    const { naturalWidth: iw, naturalHeight: ih } = sourceImage;
    const fit = Math.min(CANVAS_WIDTH / iw, CANVAS_HEIGHT / ih);
    const w = iw * fit;
    const h = ih * fit;
    ctx.drawImage(sourceImage, (CANVAS_WIDTH - w) / 2, (CANVAS_HEIGHT - h) / 2, w, h);
  }
  sourceCanvas = source;
  renderer?.setImage(source);
  requestDraw();
}

async function loadSourceImage(url) {
  if (!url) return;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Unmounted, or a newer image was chosen while this one loaded.
    if (!canvas || url !== props.image) return;
    sourceImage = img;
    seed = Math.floor(Math.random() * 2 ** 32);
    resetZoom();
    buildSource();
  } catch (e) {
    console.error("Image load error:", e);
  }
}

// ---- Exports ----
// The flat character grid of the current frame, for SVG / TXT.
function currentLines() {
  const { cols, rows, indices } = renderer.readGlyphIndices();
  const chars = Array.from(props.charSet);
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
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    charSize: props.charSize,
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

// ---- Video: one full motion loop, recorded from the canvas ----
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function recordVideo() {
  if (recording.value || !renderer?.ready || !canvas.captureStream || !window.MediaRecorder) {
    return;
  }
  const mimeType = VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return;

  recording.value = true;
  const stream = canvas.captureStream(VIDEO_FPS);
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000 });
    const chunks = [];
    recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));

    // With Motion off, a video still moves: it uses the live glitch.
    recordingMotion = props.motion === "off" ? "glitch" : props.motion;
    recorder.start();
    // Restart the loop as the recorder starts, so the clip is exactly one loop.
    cancelAnimationFrame(loopFrame);
    loopFrame = null;
    syncLoop();
    await wait(MOTION_LOOP_SECONDS * 1000);
    recorder.stop();
    await stopped;

    const type = mimeType.split(";")[0];
    const ext = type === "video/mp4" ? "mp4" : "webm";
    saveFile(new Blob(chunks, { type }), `ascii-dream.${ext}`);
  } catch (e) {
    console.error("Video recording error:", e);
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    recordingMotion = null;
    syncLoop();
    recording.value = false;
  }
}

defineExpose({ download, recording });

// ---- 3D: drag to tilt (only unzoomed, one finger; pinch stays zoom) ----
let tiltPointer = null;
let pointerCount = 0;
const clampTilt = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));

function onTiltDown(event) {
  pointerCount++;
  tiltPointer =
    pointerCount === 1 && activeMotion() === "relief" && zoom.value <= 1
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : null;
}

function onTiltMove(event) {
  if (!tiltPointer || event.pointerId !== tiltPointer.id) return;
  tilt.yaw = clampTilt(tilt.yaw + (event.clientX - tiltPointer.x) * TILT_PER_PX);
  tilt.pitch = clampTilt(tilt.pitch + (event.clientY - tiltPointer.y) * TILT_PER_PX);
  tiltPointer.x = event.clientX;
  tiltPointer.y = event.clientY;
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
  canvas.width = CANVAS_WIDTH * PIXEL_DENSITY;
  canvas.height = CANVAS_HEIGHT * PIXEL_DENSITY;
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  viewport.value.appendChild(canvas);

  const vp = viewport.value;
  vp.addEventListener("pointerdown", onTiltDown);
  vp.addEventListener("pointermove", onTiltMove);
  vp.addEventListener("pointerup", onTiltUp);
  vp.addEventListener("pointercancel", onTiltUp);

  initRenderer();
  loadSourceImage(props.image);
  syncLoop();

  fontFamily = await loadGlyphFont();
  atlasDirty = true;
  requestDraw();
});

onBeforeUnmount(() => {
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
  renderer?.destroy();
  renderer = canvas = sourceCanvas = sourceImage = null;
});

watch(() => props.image, loadSourceImage);
watch(() => props.stretch, buildSource);
watch(
  () => props.motion,
  () => {
    if (props.motion !== "relief") tilt.yaw = tilt.pitch = 0;
    if (!recording.value) syncLoop(); // a recording restores the right state when it ends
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
watch(() => [props.brightnessThreshold, props.invert, props.glitch], requestDraw);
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
