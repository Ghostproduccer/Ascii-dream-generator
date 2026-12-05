<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import AsciiGeneratorSketch from "@/components/AsciiGeneratorSketch.vue";
import ToolBox from "@/components/Toolbox/ToolBox.vue";
import { useGeneratorStore } from "@/stores/generatorStore";

const store = useGeneratorStore();
const {
  source,
  contrast,
  blackPoint,
  invert,
  stretch,
  charSize,
  charSet,
  glitch,
  format,
  relief,
  depth,
  motion,
  scale,
  color,
} = storeToRefs(store);
const sketchRef = ref(null);
const sourceError = ref("");

// Image or video; anything else is ignored.
const useFile = (file) => {
  if (file && store.setFile(file)) sourceError.value = "";
};

const onFileChange = (event) => {
  useFile(event.target.files?.[0]);
  event.target.value = ""; // allows re-selecting the same file
};

const onWebcam = async () => {
  try {
    await store.startWebcam();
    sourceError.value = "";
  } catch (e) {
    console.error("Webcam error:", e);
    sourceError.value = "Camera not available";
  }
};

const onDownload = (format) => sketchRef.value?.download(format);

// ---- Canvas overlay: play/pause (video file) and recording state ----
const mediaKind = computed(() => sketchRef.value?.mediaKind ?? null);
const recordingKind = computed(() => sketchRef.value?.recordingKind ?? null);
const playing = computed(() => sketchRef.value?.playing ?? false);
// The canvas's shape (the Format), for the layout's --ratio.
const aspect = computed(() => sketchRef.value?.aspect ?? 4 / 3);
const progressPct = computed(() => Math.round((sketchRef.value?.progress ?? 0) * 100));
const togglePlay = () => sketchRef.value?.togglePlay();
const stopRecording = () => sketchRef.value?.stopRecording();

// ---- Full screen: the canvas alone, fitted to the screen at 4:3 on black ----
// The real Fullscreen API where there is one; iPhone Safari has none for
// elements, so there it's a fixed layer over the page (CSS only).
const canvasEl = ref(null);
const fullscreen = ref(false);
const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

async function toggleFullscreen() {
  const el = canvasEl.value;
  if (fullscreen.value) {
    if (fsElement())
      await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    fullscreen.value = false;
    return;
  }
  // Set first, so the resize the browser fires already lays out full screen;
  // if the request is refused the page layer stays.
  fullscreen.value = true;
  const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
  if (request) {
    try {
      await request.call(el);
    } catch (e) {
      console.warn("Fullscreen refused, using the page layer:", e);
    }
  }
}

// A double tap / double click on the canvas in full screen.
const exitFullscreen = () => {
  if (fullscreen.value) toggleFullscreen();
};

// Native full screen starting, or Esc / the system gesture leaving it.
const onFullscreenChange = () => {
  if (!fsElement()) fullscreen.value = false;
};

// Is the event aimed at a control (which keeps its own keys)?
const inControl = (event) =>
  event.target.closest?.("input, button, select, textarea, label, [role]");

// Desktop: Space plays / pauses a video, F toggles full screen, Esc leaves the
// page-layer full screen (the native one handles Esc itself).
const onKeydown = (event) => {
  if (event.code === "Escape" && fullscreen.value && !fsElement()) {
    fullscreen.value = false;
    return;
  }
  if (inControl(event) || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "KeyF") {
    event.preventDefault();
    toggleFullscreen();
  } else if (event.code === "Space" && mediaKind.value === "video") {
    event.preventDefault();
    togglePlay();
  }
};
onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.removeEventListener("fullscreenchange", onFullscreenChange);
  document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
  // Leaving the generator turns the camera off.
  if (store.source?.kind === "webcam") store.stopSource();
});

// ---- Drag & drop an image or video anywhere on the page ----
const dragging = ref(false);
// dragenter/dragleave also fire for every child crossed, so count the depth.
let dragDepth = 0;
const hasFiles = (event) => event.dataTransfer?.types.includes("Files");

function onDragEnter(event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  dragging.value = true;
}

function onDragOver(event) {
  if (!hasFiles(event)) return;
  event.preventDefault(); // allows the drop (and stops the browser opening the file)
  event.dataTransfer.dropEffect = "copy";
}

function onDragLeave(event) {
  if (!hasFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragging.value = false;
}

function onDrop(event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  dragging.value = false;
  useFile(Array.from(event.dataTransfer.files).find((f) => /^(image|video)\//.test(f.type)));
}
</script>

<template>
  <main
    class="layout"
    :class="{ 'is-fullscreen': fullscreen }"
    :style="{ '--ratio': aspect }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="stage">
      <div ref="canvasEl" class="canvas" :class="{ dragging, fullscreen }">
        <AsciiGeneratorSketch
          ref="sketchRef"
          :source="source"
          :contrast="contrast"
          :black-point="blackPoint"
          :invert="invert"
          :stretch="stretch"
          :glitch="glitch"
          :relief="relief"
          :depth="depth"
          :motion="motion"
          :format="format"
          :fullscreen="fullscreen"
          @exit-fullscreen="exitFullscreen"
          :scale="scale"
          :color="color"
          :char-size="charSize"
          :char-set="charSet"
        />
        <!-- Bottom-left of the canvas: play/pause (not in full screen, where
             Space still works), or the recording state. -->
        <div class="canvas-overlay">
          <button
            v-if="recordingKind === 'live'"
            type="button"
            class="overlay-btn rec"
            @click="stopRecording"
          >
            <span class="rec-dot" aria-hidden="true">●</span> REC ■ Stop
          </button>
          <span v-else-if="recordingKind === 'file'" class="overlay-btn rec" role="status">
            <span class="rec-dot" aria-hidden="true">●</span> REC {{ progressPct }}%
          </span>
          <button
            v-else-if="mediaKind === 'video' && !fullscreen"
            type="button"
            class="overlay-btn"
            :aria-label="playing ? 'Pause' : 'Play'"
            @click="togglePlay"
          >
            {{ playing ? "❚❚" : "▶" }}
          </button>
        </div>
        <!-- Bottom-right of the canvas: enters full screen. Hidden there:
             double tap / click, Esc or F leave it. -->
        <button
          v-if="!fullscreen"
          type="button"
          class="overlay-btn fullscreen-btn"
          aria-label="Full screen"
          title="Full screen (F)"
          @click="toggleFullscreen"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
            />
          </svg>
        </button>
        <div v-if="dragging" class="drop-hint" aria-hidden="true">Drop your image or video</div>
      </div>
    </div>

    <div class="toolbox-slot">
      <ToolBox :recording="sketchRef?.recording ?? false" @download="onDownload">
        <template #actions>
          <div class="source-actions">
            <label class="custom-file-upload">
              New file
              <input type="file" accept="image/*,video/*" @change="onFileChange" />
            </label>
            <button type="button" class="custom-file-upload" @click="onWebcam">Webcam</button>
          </div>
          <p v-if="sourceError" class="source-error" role="alert">{{ sourceError }}</p>
        </template>
      </ToolBox>
    </div>
  </main>
</template>

<style scoped>
/* ---------- Mobile (base): full-screen shell, canvas above a drawer ---------- */
.layout {
  /* The canvas's ratio, and the frame (padding + border) the side-panel
     layouts draw around it. */
  --ratio: calc(4 / 3);
  --frame: calc(1rem + 2px);

  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
}

/* Takes all the height left; the canvas fits inside it at 4:3. When the
   drawer opens, this shrinks and the canvas scales down instead of being covered. */
.stage {
  flex: 1;
  min-height: 0;
  container-type: size;
  display: grid;
  place-items: center;
  /* Clear of the notch / status bar; the drawer handles the bottom inset. */
  padding-top: env(safe-area-inset-top);
}

/* Edge to edge: as big as the stage allows at 4:3 (full width on a phone). */
.canvas {
  position: relative;
  width: min(100cqw, 100cqh * var(--ratio));
}

/* Full screen: the canvas alone over everything, on black. The sketch gives
   its canvas the screen's shape; until it has, contain keeps it undistorted.
   Fixed positioning also covers browsers without the Fullscreen API. */
.canvas.fullscreen {
  position: fixed;
  inset: 0;
  z-index: 100;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  display: block;
  background: #000;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
    env(safe-area-inset-left);
}

.canvas.fullscreen :deep(.canvas-container),
.canvas.fullscreen :deep(.viewport) {
  width: 100%;
  height: 100%;
  border: none;
  padding: 0;
}

.canvas.fullscreen :deep(.viewport canvas) {
  height: 100% !important;
  object-fit: contain;
}

/* A container can trap a fixed child (the page-layer full screen on iPhone):
   none while full screen. Highest specificity, so it beats the desktop rules. */
.layout.is-fullscreen,
.layout.is-fullscreen .stage {
  container-type: normal;
}

/* Bottom-right corner, mirroring play/pause. */
.fullscreen-btn {
  position: absolute;
  right: var(--overlay-inset, 0.5rem);
  bottom: var(--overlay-inset, 0.5rem);
  padding: 0;
}

.canvas.fullscreen .canvas-overlay {
  --overlay-inset: calc(1rem + env(safe-area-inset-bottom));
}

/* Drag & drop target, over the canvas while a file is dragged on the page. */
.drop-hint {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border: 2px dashed var(--color-primary);
  background: rgba(0, 0, 0, 0.7);
  color: var(--color-primary);
  letter-spacing: 0.1em;
  pointer-events: none;
}

/* Play/pause and REC, inside the canvas's bottom-left corner (and its frame). */
.canvas-overlay {
  --overlay-inset: 0.5rem;
  position: absolute;
  left: var(--overlay-inset);
  bottom: var(--overlay-inset);
  display: flex;
}

.overlay-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  min-width: 2.25rem;
  min-height: 2.25rem;
  justify-content: center;
  padding: 0.2rem 0.6rem;
  font: inherit;
  font-size: 0.8rem;
  letter-spacing: inherit;
  color: var(--color-primary);
  background: rgba(0, 0, 0, 0.6);
  border: 1px solid var(--color-muted);
  cursor: pointer;
}

@media (hover: hover) {
  button.overlay-btn:hover {
    border-color: var(--color-primary);
  }
}

span.overlay-btn {
  cursor: default;
}

.rec-dot {
  color: #ff2a2a;
  animation: rec-blink 1s steps(1) infinite;
}

@keyframes rec-blink {
  50% {
    opacity: 0.2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .rec-dot {
    animation: none;
  }
}

.toolbox-slot {
  flex: none;
}

/* New file + Webcam, side by side. */
.source-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

button.custom-file-upload {
  font: inherit;
  letter-spacing: inherit;
  color: inherit;
  background: none;
}

.source-error {
  margin: 0;
  font-size: 0.8rem;
  color: #ff6b6b;
}

.custom-file-upload {
  /* Contains the hidden input, which would otherwise poke out of the drawer
     and make the page scrollable. */
  position: relative;
  border: 1px solid var(--color-primary);
  padding: 0.4rem 1rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap);
}

@media (hover: hover) {
  .custom-file-upload:hover {
    color: var(--color-background);
    font-weight: bold;
    background: var(--color-muted);
  }
}

.custom-file-upload:focus-within {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}

.custom-file-upload input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  overflow: hidden;
}

/* ---------- Landscape phone: canvas left, controls panel right ---------- */
@media (orientation: landscape) and (max-height: 599px) {
  .layout {
    flex-direction: row;
  }

  /* The largest framed 4:3 canvas that fits, with a little breathing room. */
  .canvas {
    width: max(
      0px,
      min(100cqw - 1rem, (100cqh - 1rem - var(--frame)) * var(--ratio) + var(--frame))
    );
  }

  .toolbox-slot {
    width: min(20rem, 45%);
  }

  .canvas-overlay,
  .fullscreen-btn {
    --overlay-inset: calc(0.5rem + 1px + 0.5rem);
  }
}

/* ---------- Desktop: canvas + toolbox, centred and aligned as one group ---------- */
@media (min-width: 900px) and (min-height: 600px) {
  .layout {
    --toolbox-w: 20rem;
    --columns-gap: 2rem;
    /* #app shrinks its child to fit, so the layout claims the full width; it
       is the container the canvas measures its free width against.
       #app provides the margin around the page (--generator-margin). */
    width: 100%;
    container-type: inline-size;
    flex-direction: row;
    justify-content: center;
    /* Both columns share their top and bottom edges: the toolbox stretches
       to the canvas's height (see .toolbox-slot). */
    align-items: stretch;
    gap: var(--columns-gap);
    padding: 0;
    height: auto;
    overflow: visible;
    overscroll-behavior: auto;
  }

  /* Hugs the canvas, so the group (canvas + toolbox) is what gets centred. */
  .stage {
    flex: none;
    container-type: normal;
    display: block;
    padding-top: 0;
  }

  /* The largest framed 4:3 canvas that fits beside the toolbox and within
     one window height. */
  .canvas {
    width: max(
      0px,
      min(
        100cqw - var(--toolbox-w) - var(--columns-gap),
        (100dvh - 2 * var(--generator-margin) - var(--frame)) * var(--ratio) + var(--frame)
      )
    );
  }

  .canvas-overlay,
  .fullscreen-btn {
    --overlay-inset: calc(0.5rem + 1px + 0.5rem);
  }

  /* Matches the Download menu below it. */
  .custom-file-upload {
    justify-content: flex-start;
    min-height: 0;
    padding: 0.4em 0.6em;
    border-color: var(--color-muted);
  }

  /* Size containment: the toolbox's content never sets the row's height, so
     the canvas alone does and the toolbox scrolls inside it. */
  .toolbox-slot {
    flex: none;
    width: var(--toolbox-w);
    contain: size;
  }
}
</style>
