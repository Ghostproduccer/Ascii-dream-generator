<script setup>
import { computed, reactive, ref, watch } from "vue";
import { EXPORT_FORMATS, EXPORT_FPS } from "@/constants";
import { exportName } from "@/utils/exportName";
import { saveFile } from "@/utils/download";
import SegmentedControl from "@/components/Toolbox/SegmentedControl.vue";
import ToggleSwitch from "@/components/Toolbox/ToggleSwitch.vue";

const props = defineProps({
  open: { type: Boolean, default: false },
  exporter: { type: Object, default: null },
  format: { type: String, required: true },
  motion: { type: Boolean, default: false },
  relief: { type: Boolean, default: false },
});
const emit = defineEmits(["close"]);

const dialog = ref(null);

const kind = ref("png");
const size = reactive({ png: "k4", jpg: "k4", video: "hd", frames: "hd" });
const transparentFor = reactive({ png: false, svg: true, frames: true });
const fps = ref("30");

const info = ref(null);
const busy = ref(false);
const progress = ref(0);
const status = ref("");
const error = ref("");
let controller = null;
let statusTimer = null;

const flash = (text) => {
  status.value = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (status.value = ""), 2500);
};

const refreshInfo = async () => {
  if (props.exporter) info.value = await props.exporter.info(Number(fps.value));
};

watch(
  () => props.open,
  async (open) => {
    if (!dialog.value) return;
    if (open && !dialog.value.open) {
      error.value = "";
      dialog.value.showModal();
      await refreshInfo();
      props.exporter?.prepareSvg().catch((e) => console.error("SVG outlines:", e));
    } else if (!open && dialog.value.open) {
      dialog.value.close();
    }
  },
);
watch(fps, refreshInfo);

const isWebcam = computed(() => info.value?.mediaKind === "webcam");

const blockedReason = (value) => {
  if (!info.value?.ready) return "Load an image or video";
  if (value === "svg" && props.relief) return "Turn off 3D to export SVG";
  if (value === "frames" && isWebcam.value) return "Not available for the webcam";
  const motionKind = value === "video" || value === "frames";
  if (motionKind && info.value.mediaKind === "image" && !props.motion) {
    return "Turn on FX Motion to export motion";
  }
  return "";
};

const tiles = computed(() =>
  EXPORT_FORMATS.map((f) => ({
    ...f,
    name: f.value === "video" && isWebcam.value ? "Record" : f.name,
    reason: blockedReason(f.value),
  })),
);
const blocked = computed(() => blockedReason(kind.value));

const has4k = computed(() =>
  kind.value === "video" ? !!info.value?.video4k : !!info.value?.fits4k,
);
const sizeOptions = computed(() => [
  { name: "HD", value: "hd" },
  { name: "4K", value: "k4", disabled: !has4k.value },
]);
const FPS_OPTIONS = EXPORT_FPS.map((n) => ({ name: `${n} fps`, value: String(n) }));

const showSize = computed(() => kind.value in size);
const showTransparent = computed(() => kind.value in transparentFor);
const showFps = computed(() => kind.value === "video" || kind.value === "frames");

// Options that don't apply keep their space (hidden), so the panel never resizes.
const sizeModel = computed({
  get: () => size[kind.value] ?? "",
  set: (value) => kind.value in size && (size[kind.value] = value),
});
const transparent = computed({
  get: () => showTransparent.value && transparentFor[kind.value],
  set: (value) => kind.value in transparentFor && (transparentFor[kind.value] = value),
});

const sizeKey = computed(() =>
  showSize.value && size[kind.value] === "k4" && has4k.value ? "k4" : "hd",
);
const pixels = computed(() => info.value?.sizes[sizeKey.value] ?? { width: 0, height: 0 });

const EXT = { png: "png", jpg: "jpg", svg: "svg", video: "mp4", frames: "zip", txt: "txt" };

const named = computed(() => {
  if (!info.value) return { width: 0, height: 0 };
  if (kind.value === "svg") return info.value.frame;
  if (kind.value === "txt") return { width: info.value.grid.cols, height: info.value.grid.rows };
  return pixels.value;
});
const fileName = computed(() =>
  exportName({ format: props.format, ...named.value, ext: EXT[kind.value] }),
);

const summary = computed(() => {
  if (!info.value) return "";
  const { width, height } = named.value;
  switch (kind.value) {
    case "svg":
      return "Vector";
    case "txt":
      return `${width} × ${height} characters`;
    case "video":
    case "frames": {
      if (isWebcam.value) return "Records until you press Stop";
      const seconds = Math.round((info.value.frames / Number(fps.value)) * 10) / 10;
      return `${width} × ${height} · ${seconds} s`;
    }
    default:
      return `${width} × ${height}`;
  }
});

const canCopy = computed(() => kind.value === "png" || kind.value === "txt");
const exportLabel = computed(() =>
  kind.value === "video" && isWebcam.value ? "Record" : "Export",
);

const longSide = () => (sizeKey.value === "k4" ? 3840 : 1920);

const fail = (e) => {
  if (e?.name === "AbortError") return flash("Cancelled");
  console.error("Export error:", e);
  error.value = e?.message || "Export failed";
};

// Synchronous: the share sheet and clipboard need the tap's user activation.
function buildStill() {
  const ex = props.exporter;
  switch (kind.value) {
    case "png":
    case "jpg":
      return ex.still({ format: kind.value, longSide: longSide(), transparent: transparent.value })
        .blob;
    case "svg":
      return ex.svg({ transparent: transparent.value }).blob;
    case "txt":
      return new Blob([ex.txt().text], { type: "text/plain" });
    default:
      return null;
  }
}

async function onExport() {
  if (busy.value || blocked.value) return;
  error.value = "";
  const name = fileName.value;
  try {
    if (kind.value === "video" && isWebcam.value) {
      props.exporter.startLive({ longSide: longSide(), fps: Number(fps.value) }).catch(fail);
      emit("close");
      return;
    }
    if (kind.value !== "video" && kind.value !== "frames") {
      saveFile(buildStill(), name);
      flash("Saved");
      return;
    }
    busy.value = true;
    progress.value = 0;
    controller = new AbortController();
    const opts = {
      longSide: longSide(),
      fps: Number(fps.value),
      transparent: transparent.value,
      onProgress: (p) => (progress.value = p),
      signal: controller.signal,
    };
    const result =
      kind.value === "video" ? await props.exporter.video(opts) : await props.exporter.frames(opts);
    const finalName = result.ext ? name.replace(/\.mp4$/, `.${result.ext}`) : name;
    await saveFile(result.blob, finalName);
    flash("Saved");
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
    controller = null;
  }
}

async function onCopy() {
  if (busy.value || blocked.value || !canCopy.value) return;
  error.value = "";
  try {
    if (kind.value === "txt") {
      await navigator.clipboard.writeText(props.exporter.txt().text);
    } else {
      // Safari only allows the write if the item is created within the tap.
      const blob = buildStill();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    }
    flash("Copied");
  } catch (e) {
    console.error("Copy error:", e);
    error.value = "Copy isn't available in this browser";
  }
}

const onCancel = () => controller?.abort();

const close = () => {
  if (!busy.value) emit("close");
};

const onDialogCancel = (event) => {
  event.preventDefault();
  close();
};

const onDialogClick = (event) => {
  if (event.target === dialog.value) close();
};
</script>

<template>
  <dialog
    ref="dialog"
    class="export"
    aria-labelledby="export-title"
    @cancel="onDialogCancel"
    @close="emit('close')"
    @click="onDialogClick"
  >
    <div class="panel">
      <header class="head">
        <h2 id="export-title" class="title">Export</h2>
        <button type="button" class="close" aria-label="Close" :disabled="busy" @click="close">
          ✕
        </button>
      </header>

      <div class="tiles" role="radiogroup" aria-label="Format">
        <button
          v-for="tile in tiles"
          :key="tile.value"
          type="button"
          role="radio"
          class="tile"
          :class="{ on: kind === tile.value, blocked: tile.reason }"
          :aria-checked="kind === tile.value"
          :disabled="busy || !!tile.reason"
          :title="tile.reason || undefined"
          @click="kind = tile.value"
        >
          {{ tile.name }}
        </button>
      </div>

      <div class="options" :class="{ disabled: busy || blocked }" :inert="busy || !!blocked">
        <div class="row">
          <div :class="{ off: !showSize }" :inert="!showSize">
            <SegmentedControl v-model="sizeModel" :options="sizeOptions" label="Size" hide-label />
          </div>
          <div :class="{ off: !showFps }" :inert="!showFps">
            <SegmentedControl v-model="fps" :options="FPS_OPTIONS" label="Frame rate" hide-label />
          </div>
        </div>
        <div class="switch-box" :class="{ off: !showTransparent }" :inert="!showTransparent">
          <ToggleSwitch v-model="transparent" label="Transparent" />
        </div>
      </div>

      <p class="summary" :class="{ blocked }" :title="fileName">{{ blocked || summary }}</p>

      <div v-if="busy" class="progress-row">
        <div
          class="progress"
          role="progressbar"
          :aria-valuenow="Math.round(progress * 100)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span :style="{ width: `${progress * 100}%` }"></span>
        </div>
        <span class="pct">{{ Math.round(progress * 100) }}%</span>
        <button type="button" class="rack-btn" @click="onCancel">Cancel</button>
      </div>
      <div v-else class="actions">
        <span class="status" :class="{ error }" :role="error ? 'alert' : 'status'" :title="error">
          {{ error || status }}
        </span>
        <button type="button" class="rack-btn" :disabled="!!blocked || !canCopy" @click="onCopy">
          Copy
        </button>
        <button type="button" class="rack-btn primary" :disabled="!!blocked" @click="onExport">
          {{ exportLabel }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.export {
  /* The global margin reset would otherwise pin the dialog top-left. */
  margin: auto;
  width: min(21rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  padding: 0;
  color: var(--color-primary);
  background: var(--color-background);
  border: 1px solid var(--color-muted);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.export::backdrop {
  background: var(--color-scrim);
}

@media (max-width: 599px) {
  .export {
    width: 100%;
    max-width: 100%;
    margin: auto 0 0;
    border-width: 1px 0 0;
  }
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom));
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  font-size: 0.85rem;
  font-weight: normal;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.close {
  min-width: 2.25rem;
  min-height: 2.25rem;
  padding: 0;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

@media (hover: hover) {
  .close:hover {
    color: var(--color-primary);
  }
}

.tiles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1px;
  background: var(--color-secondary);
  border: 1px solid var(--color-secondary);
}

.tile {
  min-width: 0;
  min-height: 2.25rem;
  padding: 0.35rem;
  font: inherit;
  font-size: 0.75rem;
  letter-spacing: 0.05em;
  color: var(--color-primary);
  background: var(--color-background);
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s;
}

@media (hover: hover) {
  .tile:not(.on):hover {
    background: color-mix(in srgb, var(--color-secondary) 35%, var(--color-background));
  }
}

.tile.on {
  color: var(--color-background);
  font-weight: bold;
  background: var(--color-primary);
}

.tile.blocked {
  color: var(--color-secondary);
  cursor: default;
}

.tile.on.blocked {
  color: var(--color-background);
  background: var(--color-muted);
}

.tile:focus-visible {
  outline: 1px solid var(--color-primary);
  outline-offset: -3px;
}

.options {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.options.disabled {
  opacity: 0.35;
  pointer-events: none;
}

.row {
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 0.75rem;
}

.off {
  visibility: hidden;
}

.switch-box {
  border: 1px solid var(--color-secondary);
}

.summary {
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.summary.blocked {
  color: var(--color-muted);
}

.actions,
.progress-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.status {
  flex: 1;
  min-width: 0;
  font-size: 0.8rem;
  color: var(--color-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status.error {
  color: var(--color-danger);
}

.actions .rack-btn {
  min-width: 5rem;
  min-height: 2.25rem;
  font-size: 0.8rem;
}

@media (pointer: coarse) {
  .actions .rack-btn {
    min-height: var(--tap);
  }
}

.rack-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.rack-btn.primary {
  color: var(--color-background);
  font-weight: bold;
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.progress {
  flex: 1;
  height: 2px;
  background: var(--color-secondary);
}

.progress span {
  display: block;
  height: 100%;
  background: var(--color-primary);
}

.pct {
  min-width: 3ch;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

@media (prefers-reduced-motion: reduce) {
  .tile {
    transition: none;
  }
}
</style>
