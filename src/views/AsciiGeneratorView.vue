<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import AsciiGeneratorSketch from "@/components/AsciiGeneratorSketch.vue";
import ToolBox from "@/components/Toolbox/ToolBox.vue";
import { useGeneratorStore } from "@/stores/generatorStore";

const store = useGeneratorStore();
const { source, contrast, blackPoint, tones, invert, stretch, charSize, charSet, glitch, motion } =
  storeToRefs(store);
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
const progressPct = computed(() => Math.round((sketchRef.value?.progress ?? 0) * 100));
const togglePlay = () => sketchRef.value?.togglePlay();
const stopRecording = () => sketchRef.value?.stopRecording();

const toggleFullscreen = () => {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
};

// Desktop: Space plays / pauses a video and F toggles fullscreen, unless a
// control has the focus.
const onKeydown = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, button, select, textarea, label, [role]")) return;
  if (event.code === "Space" && mediaKind.value === "video") {
    event.preventDefault();
    togglePlay();
  } else if (event.code === "KeyF") {
    event.preventDefault();
    toggleFullscreen();
  }
};
onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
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
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="stage">
      <div class="canvas" :class="{ dragging }">
        <AsciiGeneratorSketch
          ref="sketchRef"
          :source="source"
          :contrast="contrast"
          :black-point="blackPoint"
          :tones="tones"
          :invert="invert"
          :stretch="stretch"
          :glitch="glitch"
          :motion="motion"
          :char-size="charSize"
          :char-set="charSet"
        />
        <!-- Bottom-left of the canvas: play/pause, or the recording state. -->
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
            v-else-if="mediaKind === 'video'"
            type="button"
            class="overlay-btn"
            :aria-label="playing ? 'Pause' : 'Play'"
            @click="togglePlay"
          >
            {{ playing ? "❚❚" : "▶" }}
          </button>
        </div>
        <div v-if="dragging" class="drop-hint" aria-hidden="true">Drop your image or video</div>
      </div>
    </div>

    <div class="toolbox-slot">
      <ToolBox
        :recording-kind="recordingKind"
        :progress="sketchRef?.progress ?? 0"
        :media-kind="mediaKind"
        @download="onDownload"
        @stop-recording="stopRecording"
        @fullscreen="toggleFullscreen"
      >
        <template #source>
          <div class="source-actions">
            <label class="rack-btn file-btn">
              <span class="src-icon" aria-hidden="true">▤</span> File
              <input type="file" accept="image/*,video/*" @change="onFileChange" />
            </label>
            <button
              type="button"
              class="rack-btn"
              :class="{ live: mediaKind === 'webcam' }"
              :aria-pressed="mediaKind === 'webcam'"
              @click="onWebcam"
            >
              <span class="src-icon" aria-hidden="true">◉</span> Webcam
            </button>
          </div>
          <p class="source-hint">or drop an image / video anywhere</p>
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

.source-error {
  margin: 0;
  font-size: 0.8rem;
  color: #ff6b6b;
}

.source-hint {
  margin-top: -0.35rem;
  font-size: 0.7rem;
  color: var(--color-muted);
}

/* Wraps the hidden file input (which would otherwise poke out of the drawer
   and make the page scrollable). */
.file-btn {
  position: relative;
}

.file-btn:focus-within {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}

.file-btn input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  overflow: hidden;
}

.source-actions .rack-btn {
  justify-content: center;
}

.src-icon {
  font-size: 0.95rem;
  letter-spacing: 0;
}

/* The camera is the live source. */
.rack-btn.live {
  border-color: var(--color-primary);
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

  .canvas-overlay {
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

  .canvas-overlay {
    --overlay-inset: calc(0.5rem + 1px + 0.5rem);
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
