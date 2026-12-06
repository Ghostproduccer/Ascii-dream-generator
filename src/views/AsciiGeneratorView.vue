<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import AsciiGeneratorSketch from "@/components/AsciiGeneratorSketch.vue";
import ToolBox from "@/components/Toolbox/ToolBox.vue";
import ExportPanel from "@/components/Export/ExportPanel.vue";
import { useGeneratorStore } from "@/stores/generatorStore";
import { EXPORT_SIZES } from "@/constants";

const store = useGeneratorStore();
const { source, settings, cameraCount } = storeToRefs(store);
const sketchRef = ref(null);
const sourceError = ref("");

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

const onFlipCamera = async () => {
  try {
    await store.flipCamera();
    sourceError.value = "";
  } catch (e) {
    console.error("Camera switch error:", e);
    sourceError.value = "Couldn't switch camera";
  }
};

const startCameraRecording = async () => {
  try {
    sourceError.value = "";
    await sketchRef.value?.exporter.startLive({ longSide: EXPORT_SIZES.hd, fps: 30 });
  } catch (e) {
    console.error("Video recording error:", e);
    sourceError.value = e?.message || "Recording failed";
  }
};

const FLIP_ICON =
  "M2.5 6.5A5.5 5.5 0 0 1 13 5M13 1.5V5H9.5M13.5 9.5A5.5 5.5 0 0 1 3 11M3 14.5V11h3.5";

const exportOpen = ref(false);

const errorMessage = computed(() => sourceError.value || sketchRef.value?.error || "");
const mediaKind = computed(() => sketchRef.value?.mediaKind ?? null);
const recordingKind = computed(() => sketchRef.value?.recordingKind ?? null);
const playing = computed(() => sketchRef.value?.playing ?? false);
const aspect = computed(() => sketchRef.value?.aspect ?? 4 / 3);
const progressPct = computed(() => Math.round((sketchRef.value?.progress ?? 0) * 100));
const togglePlay = () => sketchRef.value?.togglePlay();
const stopRecording = () => sketchRef.value?.stopRecording();
const liveRecording = computed(() => recordingKind.value === "live");
const toggleCameraRecording = () =>
  liveRecording.value ? stopRecording() : startCameraRecording();

const recordSeconds = ref(0);
let recordTimer = null;
watch(liveRecording, (live) => {
  clearInterval(recordTimer);
  recordSeconds.value = 0;
  if (live) recordTimer = setInterval(() => recordSeconds.value++, 1000);
});
const recordClock = computed(() => {
  const m = Math.floor(recordSeconds.value / 60);
  const sec = recordSeconds.value % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
});

// iPhone Safari has no element Fullscreen API: there it's a fixed layer (CSS).
const canvasEl = ref(null);
const fullscreen = ref(false);
const cameraMode = computed(() => fullscreen.value && mediaKind.value === "webcam");

const touchQuery = matchMedia("(pointer: coarse)");
const isPhone = ref(touchQuery.matches);
const onPointerTypeChange = (event) => (isPhone.value = event.matches);
const phoneCamera = computed(() => isPhone.value && mediaKind.value === "webcam");
const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

async function toggleFullscreen() {
  const el = canvasEl.value;
  if (fullscreen.value) {
    if (fsElement())
      await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    fullscreen.value = false;
    return;
  }
  // Set first, so the resize the browser fires already lays out full screen.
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

const exitFullscreen = () => {
  if (fullscreen.value) toggleFullscreen();
};

const onFullscreenChange = () => {
  if (!fsElement()) fullscreen.value = false;
};

const inControl = (event) =>
  event.target.closest?.("input, button, select, textarea, label, [role]");

// Native full screen handles Esc itself; the page layer needs it here.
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
  touchQuery.addEventListener("change", onPointerTypeChange);
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);
});
onBeforeUnmount(() => {
  clearInterval(recordTimer);
  window.removeEventListener("keydown", onKeydown);
  touchQuery.removeEventListener("change", onPointerTypeChange);
  document.removeEventListener("fullscreenchange", onFullscreenChange);
  document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
  if (store.source?.kind === "webcam") store.stopSource();
});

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
  event.preventDefault(); // allows the drop instead of the browser opening the file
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
          v-bind="settings"
          :source="source"
          :fullscreen="fullscreen"
          @exit-fullscreen="exitFullscreen"
        />
        <div v-if="!cameraMode" class="canvas-overlay">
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
          <template v-else-if="mediaKind === 'webcam'">
            <button
              v-if="!isPhone"
              type="button"
              class="overlay-btn"
              aria-label="Record video"
              @click="startCameraRecording"
            >
              <span class="rec-dot idle" aria-hidden="true">●</span> REC
            </button>
            <button
              v-if="cameraCount > 1"
              type="button"
              class="overlay-btn"
              aria-label="Switch camera"
              title="Switch camera"
              @click="onFlipCamera"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path :d="FLIP_ICON" fill="none" stroke="currentColor" stroke-width="1.5" />
              </svg>
            </button>
          </template>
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
        <button
          v-if="!fullscreen"
          type="button"
          class="overlay-btn fullscreen-btn"
          :aria-label="phoneCamera ? 'Open camera' : 'Full screen'"
          :title="phoneCamera ? 'Open camera' : 'Full screen (F)'"
          @click="toggleFullscreen"
        >
          <svg
            v-if="phoneCamera"
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <path d="M1.5 4.5h3l1.5-2h4l1.5 2h3v9h-13z" />
            <circle cx="8" cy="9" r="2.5" />
          </svg>
          <svg v-else viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
            />
          </svg>
        </button>
        <template v-if="cameraMode">
          <div v-if="liveRecording" class="camera-timer" role="status">
            <span class="rec-dot" aria-hidden="true">●</span> {{ recordClock }}
          </div>
          <div class="camera-bar">
            <p v-if="errorMessage" class="camera-error" role="alert">{{ errorMessage }}</p>
            <button
              type="button"
              class="camera-side"
              aria-label="Exit full screen"
              @click="toggleFullscreen"
            >
              <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
                <path
                  d="M3 3l10 10M13 3L3 13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                />
              </svg>
            </button>
            <button
              type="button"
              class="shutter"
              :class="{ recording: liveRecording }"
              :aria-label="liveRecording ? 'Stop recording' : 'Record video'"
              @click="toggleCameraRecording"
            >
              <span class="shutter-core" aria-hidden="true"></span>
            </button>
            <button
              v-if="cameraCount > 1 && !liveRecording"
              type="button"
              class="camera-side"
              aria-label="Switch camera"
              @click="onFlipCamera"
            >
              <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
                <path :d="FLIP_ICON" fill="none" stroke="currentColor" stroke-width="1.5" />
              </svg>
            </button>
            <span v-else class="camera-side" aria-hidden="true"></span>
          </div>
        </template>
        <div v-if="dragging" class="drop-hint" aria-hidden="true">Drop your image or video</div>
      </div>
    </div>

    <div class="toolbox-slot">
      <ToolBox :recording="sketchRef?.recording ?? false" @export="exportOpen = true">
        <template #actions>
          <div class="source-actions">
            <label class="custom-file-upload">
              New file
              <input type="file" accept="image/*,video/*" @change="onFileChange" />
            </label>
            <button type="button" class="custom-file-upload" @click="onWebcam">Webcam</button>
          </div>
          <p v-if="errorMessage" class="source-error" role="alert">{{ errorMessage }}</p>
        </template>
      </ToolBox>
    </div>

    <ExportPanel
      :open="exportOpen"
      :exporter="sketchRef?.exporter ?? null"
      :format="settings.format"
      :motion="settings.motion"
      :relief="settings.relief"
      @close="exportOpen = false"
    />
  </main>
</template>

<style scoped>
.layout {
  --ratio: calc(4 / 3);
  --frame: calc(1rem + 2px);
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
}

.stage {
  flex: 1;
  min-height: 0;
  container-type: size;
  display: grid;
  place-items: center;
  padding-top: env(safe-area-inset-top);
}

.canvas {
  position: relative;
  width: min(100cqw, 100cqh * var(--ratio));
}

.canvas.fullscreen {
  position: fixed;
  inset: 0;
  z-index: 100;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  display: block;
  background: var(--color-canvas);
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

/* A size container would trap the fixed full-screen layer on iPhone. */
.layout.is-fullscreen,
.layout.is-fullscreen .stage {
  container-type: normal;
}

.fullscreen-btn {
  position: absolute;
  right: var(--overlay-inset, 0.5rem);
  bottom: var(--overlay-inset, 0.5rem);
  padding: 0;
}

.canvas.fullscreen .canvas-overlay {
  --overlay-inset: calc(1rem + env(safe-area-inset-bottom));
}

.drop-hint {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border: 2px dashed var(--color-primary);
  background: var(--color-scrim);
  color: var(--color-primary);
  letter-spacing: 0.1em;
  pointer-events: none;
}

.canvas-overlay {
  --overlay-inset: 0.5rem;
  position: absolute;
  left: var(--overlay-inset);
  bottom: var(--overlay-inset);
  display: flex;
  gap: 0.5rem;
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
  background: color-mix(in srgb, var(--color-canvas) 60%, transparent);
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
  color: var(--color-danger);
  animation: rec-blink 1s steps(1) infinite;
}

@keyframes rec-blink {
  50% {
    opacity: 0.2;
  }
}

.rec-dot.idle {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .rec-dot {
    animation: none;
  }
}

.camera-timer {
  position: absolute;
  top: calc(1rem + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  padding: 0.2rem 0.6rem;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-canvas) 60%, transparent);
}

.camera-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  justify-items: center;
  padding: 1rem 1.5rem calc(1.5rem + env(safe-area-inset-bottom));
  background: color-mix(in srgb, var(--color-canvas) 50%, transparent);
}

.camera-error {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin: 0;
  padding: 0.25rem 1rem;
  text-align: center;
  font-size: 0.8rem;
  color: var(--color-danger);
}

.camera-side {
  display: grid;
  place-items: center;
  width: var(--tap);
  height: var(--tap);
  padding: 0;
  color: var(--color-primary);
  background: none;
  border: 1px solid var(--color-muted);
  border-radius: 50%;
  cursor: pointer;
}

span.camera-side {
  border: none;
}

.shutter {
  display: grid;
  place-items: center;
  width: 4.5rem;
  height: 4.5rem;
  padding: 0;
  background: none;
  border: 3px solid var(--color-primary);
  border-radius: 50%;
  cursor: pointer;
}

.shutter-core {
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 50%;
  background: var(--color-danger);
  transition:
    width 0.2s,
    height 0.2s,
    border-radius 0.2s;
}

.shutter.recording .shutter-core {
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 0.25rem;
}

@media (prefers-reduced-motion: reduce) {
  .shutter-core {
    transition: none;
  }
}

.toolbox-slot {
  flex: none;
}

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
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin: 0 0 0.25rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.8rem;
  color: var(--color-danger);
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

@media (orientation: landscape) and (max-height: 599px) {
  .layout {
    flex-direction: row;
  }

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

@media (min-width: 900px) and (min-height: 600px) {
  .layout {
    --toolbox-w: 20rem;
    --columns-gap: 2rem;
    /* #app shrinks its child to fit; the canvas measures its free width against this. */
    width: 100%;
    container-type: inline-size;
    flex-direction: row;
    justify-content: center;
    align-items: stretch;
    gap: var(--columns-gap);
    padding: 0;
    height: auto;
    overflow: visible;
    overscroll-behavior: auto;
  }

  .stage {
    flex: none;
    container-type: normal;
    display: block;
    padding-top: 0;
  }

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
