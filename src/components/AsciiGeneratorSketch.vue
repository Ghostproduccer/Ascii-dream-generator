<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import p5 from "p5";
import { CANVAS_SIZE, FONT_URL, PIXEL_DENSITY } from "@/constants";
import { brightnessToChar, buildSvg, computeGrid, getBrightness } from "@/utils/ascii";
import { downloadBlob, downloadUrl } from "@/utils/download";

const props = defineProps({
  image: { type: String, default: null },
  brightnessThreshold: { type: Number, required: true },
  invert: { type: Boolean, default: false },
  charSize: { type: Number, default: 10 },
  charSet: { type: String, default: "@%#*+=-:. " },
});

const canvasContainer = ref(null);

// Not reactive on purpose: large data the template never renders.
let sketch = null;
let sourceImage = null;
let lastRender = null;

const render = (p) => {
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
    p.createCanvas(CANVAS_SIZE, CANVAS_SIZE).parent(canvasContainer.value);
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
    sourceImage = img;
    // No-op before setup finishes; p5's first draw after setup renders it instead.
    sketch.redraw();
  } catch (e) {
    console.error("Image load error:", e);
  }
}

function download(format) {
  if (!lastRender) return;

  switch (format) {
    case "svg":
      downloadBlob(buildSvg(lastRender), "image/svg+xml", "ascii-dream.svg");
      break;
    case "txt":
      downloadBlob(lastRender.lines.join("\n"), "text/plain", "ascii-dream.txt");
      break;
    case "png":
    case "jpg": {
      const canvas = canvasContainer.value?.querySelector("canvas");
      if (!canvas) return;
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      downloadUrl(canvas.toDataURL(mime, 0.9), `ascii-dream.${format}`);
      break;
    }
  }
}

defineExpose({ download });

onMounted(() => {
  sketch = new p5(createSketch);
  loadSourceImage(props.image);
});

onBeforeUnmount(() => {
  sketch?.remove();
  sketch = null;
});

watch(() => props.image, loadSourceImage);
watch(
  () => [props.brightnessThreshold, props.invert, props.charSize, props.charSet],
  () => sketch?.redraw(),
);
</script>

<template>
  <div ref="canvasContainer" class="canvas-container"></div>
</template>

<style scoped>
.canvas-container {
  border: 1px solid var(--color-muted);
  padding: 0.5rem;
  background-color: #000;
}
</style>
