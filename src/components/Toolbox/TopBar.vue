<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import { CHAR_SIZE_RANGE, DOWNLOAD_FORMATS, GLITCH_RANGE, THRESHOLD_RANGE } from "@/constants";
import { useGeneratorStore } from "@/stores/generatorStore";
import BarPopover from "./BarPopover.vue";
import CharSelect from "./CharSelect.vue";
import MotionSelect from "./MotionSelect.vue";
import SliderComponent from "./SliderComponent.vue";
import ToggleSwitch from "./ToggleSwitch.vue";

defineProps({
  // A video is being recorded: the Download menu says so.
  recording: { type: Boolean, default: false },
  // Faded out (auto-hide): out of the tab order and unclickable.
  faded: { type: Boolean, default: false },
});

const emit = defineEmits(["download", "fullscreen"]);

const { brightnessThreshold, invert, stretch, charSize, charSet, glitch, motion } =
  storeToRefs(useGeneratorStore());

// The one open popover, by name (null: none).
const openGroup = ref(null);
const bind = (name) => ({
  open: openGroup.value === name,
  "onUpdate:open": (value) => (openGroup.value = value ? name : null),
});

const onDownload = (format) => {
  openGroup.value = null;
  emit("download", format);
};

// ---- Pointer / focus on the bar: keeps it visible ----
const hovered = ref(false);
const focused = ref(false);
const bar = ref(null);
const onFocusOut = (event) => (focused.value = !!bar.value?.contains(event.relatedTarget));

// ---- Browser fullscreen ----
const canFullscreen = typeof document !== "undefined" && document.fullscreenEnabled;
const isFullscreen = ref(false);
const syncFullscreen = () => (isFullscreen.value = !!document.fullscreenElement);
onMounted(() => document.addEventListener("fullscreenchange", syncFullscreen));
onBeforeUnmount(() => document.removeEventListener("fullscreenchange", syncFullscreen));

defineExpose({
  // Something on the bar is in use: it mustn't fade away.
  busy: () => openGroup.value !== null || hovered.value || focused.value,
  closeAll: () => (openGroup.value = null),
});
</script>

<template>
  <header
    ref="bar"
    class="topbar"
    :class="{ faded }"
    :inert="faded"
    aria-label="Controls"
    @pointerenter="hovered = true"
    @pointerleave="hovered = false"
    @focusin="focused = true"
    @focusout="onFocusOut"
  >
    <nav class="groups">
      <BarPopover label="Adjust" v-bind="bind('adjust')">
        <SliderComponent
          v-model="brightnessThreshold"
          label="Threshold"
          :min="THRESHOLD_RANGE.min"
          :max="THRESHOLD_RANGE.max"
        />
        <SliderComponent
          v-model="charSize"
          label="Definition"
          :min="CHAR_SIZE_RANGE.min"
          :max="CHAR_SIZE_RANGE.max"
          inverted
        />
        <SliderComponent
          v-model="glitch"
          label="Glitch"
          :min="GLITCH_RANGE.min"
          :max="GLITCH_RANGE.max"
        />
      </BarPopover>

      <BarPopover label="Style" v-bind="bind('style')">
        <CharSelect v-model="charSet" />
        <ToggleSwitch v-model="invert" label="Invert" />
        <!-- On (default): stretched to fill the canvas; off: the whole image fits. -->
        <ToggleSwitch v-model="stretch" label="Stretch" />
      </BarPopover>

      <BarPopover label="Motion" v-bind="bind('motion')">
        <MotionSelect v-model="motion" />
      </BarPopover>

      <BarPopover label="Source" v-bind="bind('source')">
        <slot name="actions" />
      </BarPopover>

      <span class="divider" aria-hidden="true"></span>

      <BarPopover label="Download" align="end" primary v-bind="bind('download')">
        <template #trigger>
          <span>{{ recording ? "● Recording…" : "⬇ Download" }}</span>
        </template>
        <ul class="formats">
          <li v-for="format in DOWNLOAD_FORMATS" :key="format.value">
            <button
              type="button"
              class="format"
              :disabled="recording"
              @click="onDownload(format.value)"
            >
              {{ format.name }}
            </button>
          </li>
        </ul>
      </BarPopover>

      <button
        v-if="canFullscreen"
        type="button"
        class="fullscreen"
        :aria-label="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'"
        :title="isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'"
        @click="emit('fullscreen')"
      >
        {{ isFullscreen ? "✕" : "⛶" }}
      </button>
    </nav>
  </header>
</template>

<style scoped>
.topbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 10;
  display: flex;
  justify-content: center;
  padding: 0.75rem 1.5rem;
  color: var(--color-primary);
  background: linear-gradient(rgb(13 13 13 / 0.7), rgb(13 13 13 / 0.45));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid rgb(163 163 163 / 0.25);
  transition:
    opacity 0.45s ease,
    transform 0.45s ease;
}

.topbar.faded {
  opacity: 0;
  transform: translateY(-100%);
  pointer-events: none;
}

.groups {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.divider {
  width: 1px;
  height: 1.4rem;
  margin-inline: 0.5rem;
  background: rgb(163 163 163 / 0.35);
}

.formats {
  list-style: none;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.format {
  width: 100%;
  padding: 0.5em 0.6em;
  font: inherit;
  letter-spacing: inherit;
  color: var(--color-muted);
  background: none;
  border: 1px solid rgb(163 163 163 / 0.45);
  cursor: pointer;
}

.format:hover:not(:disabled),
.format:focus-visible {
  color: var(--color-background);
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.format:disabled {
  opacity: 0.4;
  cursor: default;
}

.fullscreen {
  width: 2.25rem;
  height: 2.25rem;
  display: grid;
  place-items: center;
  font: inherit;
  font-size: 1.1rem;
  color: var(--color-muted);
  background: none;
  border: 1px solid transparent;
  cursor: pointer;
}

.fullscreen:hover,
.fullscreen:focus-visible {
  color: var(--color-primary);
  border-color: var(--color-muted);
}

@media (prefers-reduced-motion: reduce) {
  .topbar.faded {
    transform: none;
  }
}
</style>
