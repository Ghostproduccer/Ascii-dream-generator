<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import p5 from "p5";
import { CANVAS_SIZE, FONT_URL, PIXEL_DENSITY } from "@/constants";
import { brightnessToChar, buildSvg, computeGrid, getBrightness } from "@/utils/ascii";
import { dataUrlToBlob, saveFile } from "@/utils/download";
import { glitchPixels } from "@/utils/glitch";
import { usePinchZoom } from "@/composables/usePinchZoom";

const props = defineProps({
  image: { type: String, default: null },
  brightnessThreshold: { type: Number, required: true },
  invert: { type: Boolean, default: false },
  charSize: { type: Number, default: 10 },
  charSet: { type: String, default: "@%#*+=-:. " },
  glitch: { type: Number, default: 0 },
});

const canvasContainer = ref(null);
const viewport = ref(null);
const { scale: zoom, reset: resetZoom } = usePinchZoom(viewport);

// Not reactive on purpose: large data the template never renders.
let sketch = null;
let baseImage = null; // the loaded image, resized, untouched
let glitchSeed = 0; // new random pattern for every image
let sourceImage = null; // what the ASCII is sampled from: baseImage, glitched
let glitchDirty = false; // glitch amount changed; re-glitch before the next render
let lastRender = null;
let pendingFrame = null;

// The canvas keeps its fixed internal size (so exports are identical everywhere);
// CSS only scales how big it looks.
const canvasCssSize = `${CANVAS_SIZE}px`;

const render = (p) => {
  if (glitchDirty) applyGlitch();
  const { charSize, charSet, invert } = props;
  const maxThreshold = props.brightnessThreshold || 255;
  const { cols, rows, tileW, tileH } = computeGrid(p.width, p.height, charSize);

  p.background(0);
  p.textSize(charSize);
  p.fill(255);

  const lines = [];
  for (let row = 0; row < rows; row++) {
    const y = row * tileH + tileH / 2;
    let line = "";
    for (let col = 0; col < cols; col++) {
      const brightness = getBrightness(sourceImage, col, row, cols, rows);
      const char = brightnessToChar(brightness, charSet, maxThreshold, invert);
      p.text(char, col * tileW + tileW / 2, y);
      line += char;
    }
    lines.push(line);
  }

  lastRender = { lines, width: p.width, height: p.height, charSize, tileW, tileH };
};

const createSketch = (p) => {
  p.setup = async () => {
    p.pixelDensity(PIXEL_DENSITY);
    p.createCanvas(CANVAS_SIZE, CANVAS_SIZE).parent(viewport.value);
    try {
      p.textFont(await p.loadFont(FONT_URL));
    } catch (e) {
      console.error("Font load error:", e);
    }
    p.textAlign(p.CENTER, p.CENTER);
    p.noLoop();
    p.background(0);
  };

  p.draw = () => {
    if (sourceImage) render(p);
  };
};

async function loadSourceImage(url) {
  if (!sketch || !url) return;
  try {
    const img = await sketch.loadImage(url);
    // Unmounted, or a newer image was chosen while this one loaded.
    if (!sketch || url !== props.image) return;
    img.resize(CANVAS_SIZE, CANVAS_SIZE);
    img.loadPixels();
    baseImage = img;
    glitchSeed = Math.floor(Math.random() * 2 ** 32);
    applyGlitch();
    resetZoom();
    // No-op before setup finishes; p5's first draw after setup renders it instead.
    sketch.redraw();
  } catch (e) {
    console.error("Image load error:", e);
  }
}

// Corrupts the base image (not the ASCII), so the generation itself is unchanged.
// Only reruns when the image or the glitch amount changes.
function applyGlitch() {
  glitchDirty = false;
  if (!baseImage) return;
  const { width, height, pixels } = baseImage;
  sourceImage =
    props.glitch > 0
      ? { width, height, pixels: glitchPixels(pixels, width, height, props.glitch, glitchSeed) }
      : baseImage;
}

// Slider drags fire many input events; render at most once per frame
// (a full re-render is ~13k glyphs at the smallest char size).
function scheduleRedraw() {
  if (pendingFrame !== null || !sketch) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = null;
    sketch?.redraw();
  });
}

function cancelPendingRedraw() {
  if (pendingFrame === null) return false;
  cancelAnimationFrame(pendingFrame);
  pendingFrame = null;
  return true;
}

// Must stay synchronous: navigator.share needs the tap's user activation.
function buildExport(format) {
  switch (format) {
    case "svg":
      return new Blob([buildSvg(lastRender)], { type: "image/svg+xml" });
    case "txt":
      return new Blob([lastRender.lines.join("\n")], { type: "text/plain" });
    case "png":
    case "jpg": {
      const canvas = canvasContainer.value?.querySelector("canvas");
      if (!canvas) return null;
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      return dataUrlToBlob(canvas.toDataURL(mime, 0.9));
    }
    default:
      return null;
  }
}

function download(format) {
  // A settings change still waiting for its frame: render it now, synchronously
  // (p5's redraw() is async), so the export matches the current settings.
  // lastRender existing means setup (font, alignment) has already finished.
  if (cancelPendingRedraw() && sketch && sourceImage && lastRender) render(sketch);
  if (!lastRender) return;

  const blob = buildExport(format);
  if (blob) saveFile(blob, `ascii-dream.${format}`);
}

defineExpose({ download });

onMounted(() => {
  sketch = new p5(createSketch);
  loadSourceImage(props.image);
});

onBeforeUnmount(() => {
  cancelPendingRedraw();
  sketch?.remove();
  sketch = null;
  baseImage = sourceImage = null;
});

watch(() => props.image, loadSourceImage);
watch(
  () => props.glitch,
  () => {
    // Deferred to the render: a full glitch costs tens of ms, too much per input event.
    glitchDirty = true;
    scheduleRedraw();
  },
);
watch(
  () => [props.brightnessThreshold, props.invert, props.charSize, props.charSet],
  scheduleRedraw,
);
</script>

<template>
  <div ref="canvasContainer" class="canvas-container">
    <!-- p5 puts the canvas in here; it clips the canvas while zoomed. -->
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
  /* Pinch and pan are handled in JS. */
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

/* !important beats the inline width/height p5 sets on the canvas. */
.viewport :deep(canvas) {
  display: block;
  width: 100% !important;
  height: auto !important;
  will-change: transform;
}

/* Side panels (landscape phone, desktop): the framed canvas, as before. */
@media (orientation: landscape) and (max-height: 599px),
  (min-width: 900px) and (min-height: 600px) {
  .canvas-container {
    /* Never larger than the canvas's real size (+ padding and border). */
    max-width: calc(v-bind(canvasCssSize) + 1rem + 2px);
    border: 1px solid var(--color-muted);
    padding: 0.5rem;
  }
}
</style>
