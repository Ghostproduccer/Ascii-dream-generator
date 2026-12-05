<script setup>
import { computed, ref, useId } from "vue";

const props = defineProps({
  label: { type: String, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  // Double-click (or Delete) returns here.
  defaultValue: { type: Number, default: null },
  // Moving up / right lowers the stored value (smaller characters = more definition).
  inverted: { type: Boolean, default: false },
  orientation: {
    type: String,
    default: "vertical",
    validator: (v) => ["vertical", "horizontal"].includes(v),
  },
});

const model = defineModel({ type: Number, required: true });
const id = useId();
const track = ref(null);
const dragging = ref(false);

const mirror = (value) => props.max + props.min - value;
const clamp = (v) => Math.min(props.max, Math.max(props.min, Math.round(v)));

// What the panel shows: higher = up / right, whatever is stored.
const display = computed({
  get: () => (props.inverted ? mirror(model.value) : model.value),
  set: (value) => {
    const v = clamp(value);
    model.value = props.inverted ? mirror(v) : v;
  },
});
const fraction = computed(() => (display.value - props.min) / (props.max - props.min));
const vertical = computed(() => props.orientation === "vertical");

// ---- Pointer: press anywhere on the track, then drag ----
function setFromPointer(event) {
  const r = track.value.getBoundingClientRect();
  const f = vertical.value
    ? 1 - (event.clientY - r.top) / r.height
    : (event.clientX - r.left) / r.width;
  display.value = props.min + Math.min(1, Math.max(0, f)) * (props.max - props.min);
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  event.preventDefault();
  track.value.focus({ preventScroll: true });
  track.value.setPointerCapture(event.pointerId);
  dragging.value = true;
  setFromPointer(event);
}

const onPointerMove = (event) => dragging.value && setFromPointer(event);
const onPointerUp = () => (dragging.value = false);

const reset = () => {
  if (props.defaultValue !== null) model.value = props.defaultValue;
};

// ---- Keyboard: arrows, Shift / PageUp / PageDown for big steps, Home / End ----
function onKeydown(event) {
  const big = Math.max(1, Math.round((props.max - props.min) / 10));
  const step = event.shiftKey ? big : 1;
  const keys = {
    ArrowUp: step,
    ArrowRight: step,
    ArrowDown: -step,
    ArrowLeft: -step,
    PageUp: big,
    PageDown: -big,
  };
  if (event.key in keys) display.value += keys[event.key];
  else if (event.key === "Home") display.value = props.min;
  else if (event.key === "End") display.value = props.max;
  else if (event.key === "Delete" || event.key === "Backspace") reset();
  else return;
  event.preventDefault();
}
</script>

<template>
  <div class="fader" :class="[orientation, { dragging }]">
    <span :id="`${id}-label`" class="print">{{ label }}</span>
    <output class="lcd" :for="id" aria-hidden="true">{{ display }}</output>
    <div
      :id="id"
      ref="track"
      class="track"
      role="slider"
      tabindex="0"
      :aria-label="label"
      :aria-valuemin="min"
      :aria-valuemax="max"
      :aria-valuenow="display"
      :aria-orientation="orientation"
      :style="{ '--f': fraction }"
      :title="defaultValue !== null ? `${label} — double-click to reset` : label"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @lostpointercapture="onPointerUp"
      @dblclick="reset"
      @keydown="onKeydown"
    >
      <span class="scale" aria-hidden="true"></span>
      <span class="slot" aria-hidden="true"><span class="fill"></span></span>
      <span class="cap" aria-hidden="true"></span>
    </div>
  </div>
</template>

<style scoped>
/* Flat, brutalist: 1px lines, a solid bar for the cap, no depth. */
.fader {
  --cap-long: 1.75rem;
  --cap-short: 0.5rem;
  user-select: none;
  -webkit-user-select: none;
}

.print {
  font-size: 0.85rem;
  color: var(--color-primary);
  white-space: nowrap;
}

.lcd {
  font-variant-numeric: tabular-nums;
  font-size: 0.85rem;
  color: var(--color-muted);
  text-align: center;
  min-width: 3.4ch;
}

.dragging .lcd,
.fader:has(.track:focus-visible) .lcd {
  color: var(--color-primary);
}

.track {
  position: relative;
  touch-action: none;
  cursor: grab;
  outline: none;
}

.dragging .track {
  cursor: grabbing;
}

/* The rail: one thin line; the filled part is solid. */
.slot {
  position: absolute;
  background: var(--color-line);
}

.fill {
  position: absolute;
  background: var(--color-primary);
}

.scale {
  position: absolute;
  pointer-events: none;
}

.cap {
  position: absolute;
  background: var(--color-primary);
}

.track:focus-visible {
  outline: 1px solid var(--color-primary);
  outline-offset: 4px;
}

/* ---------- Vertical: print, value, then the fader ---------- */
.vertical {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
}

/* Three side by side in the panel: the labels need to fit. */
.vertical .print {
  font-size: 0.75rem;
  letter-spacing: 0;
}

.vertical .track {
  width: var(--cap-long);
  height: var(--fader-h, 9rem);
}

.vertical .slot {
  left: 50%;
  top: calc(var(--cap-short) / 2);
  bottom: calc(var(--cap-short) / 2);
  width: 1px;
  transform: translateX(-50%);
}

.vertical .fill {
  left: -0.5px;
  width: 2px;
  bottom: 0;
  height: calc(var(--f) * 100%);
}

/* Tick marks on the left, 11 positions. */
.vertical .scale {
  inset: calc(var(--cap-short) / 2) auto calc(var(--cap-short) / 2) 0;
  width: 0.35rem;
  background: repeating-linear-gradient(
    to bottom,
    var(--color-line) 0 1px,
    transparent 1px calc((100% - 1px) / 10)
  );
}

.vertical .cap {
  left: 0;
  width: var(--cap-long);
  height: var(--cap-short);
  bottom: calc(var(--f) * (100% - var(--cap-short)));
}

/* ---------- Horizontal: print | fader | value on one row ---------- */
.horizontal {
  display: grid;
  grid-template-columns: 6.5rem 1fr 3.4ch;
  align-items: center;
  gap: 0.75rem;
}

.horizontal .lcd {
  grid-column: 3;
  grid-row: 1;
  text-align: right;
}

.horizontal .track {
  grid-column: 2;
  grid-row: 1;
  height: var(--tap);
}

.horizontal .slot {
  top: 50%;
  left: calc(var(--cap-short) / 2);
  right: calc(var(--cap-short) / 2);
  height: 1px;
  transform: translateY(-50%);
}

.horizontal .fill {
  top: -0.5px;
  height: 2px;
  left: 0;
  width: calc(var(--f) * 100%);
}

.horizontal .scale {
  left: calc(var(--cap-short) / 2);
  right: calc(var(--cap-short) / 2);
  bottom: 0.55rem;
  height: 0.3rem;
  background: repeating-linear-gradient(
    to right,
    var(--color-line) 0 1px,
    transparent 1px calc((100% - 1px) / 10)
  );
}

.horizontal .cap {
  top: 50%;
  width: var(--cap-short);
  height: 1.4rem;
  left: calc(var(--f) * (100% - var(--cap-short)));
  transform: translateY(-50%);
}
</style>
