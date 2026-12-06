<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import {
  BLACK_POINT_RANGE,
  CHAR_SIZE_RANGE,
  CHARSETS,
  CONTRAST_RANGE,
  DEPTH_RANGE,
  DESKTOP_MEDIA_QUERY,
  FORMATS,
  GLITCH_RANGE,
  LANDSCAPE_PHONE_MEDIA_QUERY,
} from "@/constants";
import { useGeneratorStore } from "@/stores/generatorStore";
import LcdStepper from "./LcdStepper.vue";
import ToggleSwitch from "./ToggleSwitch.vue";
import SliderComponent from "./SliderComponent.vue";
import SegmentedControl from "./SegmentedControl.vue";

// Movement (px) before a press on the drawer bar becomes a drag instead of a tap.
const DRAG_SLOP = 6;
// Release speed (px/ms) that decides the direction regardless of position.
const FLING_VELOCITY = 0.4;
const SETTLE_MS = 300;

defineProps({
  // A video is being recorded: the save menus say so.
  recording: { type: Boolean, default: false },
});

const emit = defineEmits(["export"]);

const {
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
} = storeToRefs(useGeneratorStore());

// Portrait phones: a bottom drawer. Desktop and landscape phones: an always-open panel.
const open = ref(false);
const isPanel = ref(false);
let panelQuery = null;
const syncPanel = () => (isPanel.value = panelQuery.matches);

onMounted(() => {
  panelQuery = matchMedia(`${DESKTOP_MEDIA_QUERY}, ${LANDSCAPE_PHONE_MEDIA_QUERY}`);
  syncPanel();
  panelQuery.addEventListener("change", syncPanel);
});

// Closed drawer: keep its controls out of the tab order and accessibility tree.
const bodyHidden = computed(() => !open.value && !isPanel.value);

// ---- Drawer drag: the sheet follows the finger, then settles open or closed ----
const body = ref(null);
let drag = null;
let swiped = false;
let settleTimer = null;

// The cap lives in CSS (--drawer-max); the probe element resolves it to px.
const maxProbe = ref(null);
// Always the full cap, so the open drawer reaches the canvas's bottom edge.
const openHeight = () => maxProbe.value.offsetHeight;

// Inline styles override the CSS 0fr/1fr animation while dragging and settling.
const setBodyStyle = (height, transition) => {
  const style = body.value.style;
  style.transition = transition;
  style.gridTemplateRows = "1fr";
  style.height = `${height}px`;
};

const clearBodyStyle = () => {
  const style = body.value?.style;
  if (!style) return;
  // Drop the inline height without the CSS row transition kicking in.
  style.transition = "none";
  style.gridTemplateRows = "";
  style.height = "";
  void body.value.offsetHeight;
  style.transition = "";
};

const onPointerMove = (event) => {
  if (!drag) return;
  const dy = event.clientY - drag.startY;
  if (!drag.moving) {
    if (Math.abs(dy) < DRAG_SLOP) return;
    drag.moving = true;
    clearTimeout(settleTimer);
  }
  // Past either end the sheet resists, like a rubber band.
  let height = drag.startHeight - dy;
  if (height > drag.maxHeight) height = drag.maxHeight + (height - drag.maxHeight) * 0.2;
  if (height < 0) height *= 0.2;
  drag.height = Math.max(0, height);
  setBodyStyle(drag.height, "none");

  const dt = event.timeStamp - drag.lastTime;
  if (dt > 0) {
    const v = (event.clientY - drag.lastY) / dt;
    drag.velocity = drag.velocity * 0.6 + v * 0.4;
  }
  drag.lastY = event.clientY;
  drag.lastTime = event.timeStamp;
};

const removeWindowListeners = () => {
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
};

function onPointerUp(event) {
  removeWindowListeners();
  const current = drag;
  drag = null;
  if (!current?.moving) return; // a tap: the click handler toggles

  swiped = true; // the click that may follow must not toggle it back
  // Stale velocity if the finger rested before lifting.
  const velocity = event.timeStamp - current.lastTime > 100 ? 0 : current.velocity;
  const next =
    Math.abs(velocity) > FLING_VELOCITY ? velocity < 0 : current.height > current.maxHeight / 2;

  open.value = next;
  setBodyStyle(
    next ? current.maxHeight : 0,
    `height ${SETTLE_MS}ms cubic-bezier(0.2, 0.9, 0.1, 1)`,
  );
  settleTimer = setTimeout(clearBodyStyle, SETTLE_MS + 20);
}

const onPointerDown = (event) => {
  swiped = false;
  // The Export button handles its own taps.
  if (isPanel.value || event.target.closest(".export-btn")) return;
  const maxHeight = openHeight();
  // Starts from where the sheet is right now (it may still be settling).
  const startHeight = body.value.getBoundingClientRect().height;
  drag = {
    startY: event.clientY,
    startHeight,
    maxHeight,
    height: startHeight,
    lastY: event.clientY,
    lastTime: event.timeStamp,
    velocity: 0,
    moving: false,
  };
  // On window, so a drag that leaves the bar keeps working.
  removeWindowListeners();
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
};

const onToggleClick = () => {
  if (swiped) {
    swiped = false;
    return;
  }
  clearTimeout(settleTimer);
  clearBodyStyle();
  open.value = !open.value;
};

const SCROLLBAR_LINGER_MS = 900;
const scrolling = ref(false);
let scrollTimer = null;
const onScroll = () => {
  scrolling.value = true;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => (scrolling.value = false), SCROLLBAR_LINGER_MS);
};

onBeforeUnmount(() => {
  panelQuery?.removeEventListener("change", syncPanel);
  removeWindowListeners();
  clearTimeout(settleTimer);
  clearTimeout(scrollTimer);
});
</script>

<template>
  <section class="toolbox" :class="{ open }" aria-label="Controls">
    <!-- Mobile only -->
    <span ref="maxProbe" class="max-probe" aria-hidden="true"></span>
    <div class="drawer-bar" @pointerdown="onPointerDown">
      <span class="grip" aria-hidden="true">═══</span>
      <button
        type="button"
        class="drawer-toggle"
        :aria-expanded="open"
        aria-controls="toolbox-body"
        @click="onToggleClick"
      >
        ⚙ Controls {{ open ? "▾" : "▴" }}
      </button>
      <button
        type="button"
        class="rack-btn export-btn"
        :disabled="recording"
        @click="emit('export')"
      >
        Export
      </button>
    </div>

    <div id="toolbox-body" ref="body" class="drawer-body" :inert="bodyHidden">
      <div class="drawer-inner" :class="{ scrolling }" @scroll.passive="onScroll">
        <div class="drawer-content">
          <LcdStepper v-model="charSet" :options="CHARSETS" label="Character set" />

          <div class="faders">
            <SliderComponent
              v-model="contrast"
              label="Contrast"
              :min="CONTRAST_RANGE.min"
              :max="CONTRAST_RANGE.max"
            />

            <SliderComponent
              v-model="blackPoint"
              label="Black point"
              :min="BLACK_POINT_RANGE.min"
              :max="BLACK_POINT_RANGE.max"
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

            <SliderComponent
              v-model="depth"
              :class="{ off: !relief }"
              :inert="!relief"
              label="3D Depth"
              :min="DEPTH_RANGE.min"
              :max="DEPTH_RANGE.max"
            />
          </div>

          <SegmentedControl v-model="format" :options="FORMATS" label="Format" />

          <div class="toggles" role="group" aria-label="Effects">
            <ToggleSwitch v-model="invert" label="Invert" />
            <ToggleSwitch v-model="stretch" label="Stretch" />
            <ToggleSwitch v-model="scale" label="Scale" />
            <ToggleSwitch v-model="color" label="Color" />
            <ToggleSwitch v-model="relief" label="3D" latch />
            <ToggleSwitch v-model="motion" label="FX Motion" />
          </div>

          <div class="actions">
            <slot name="actions" />

            <!-- Desktop only; mobile has Export in the drawer bar -->
            <button
              type="button"
              class="rack-btn export-btn desktop-export"
              :disabled="recording"
              @click="emit('export')"
            >
              Export
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ---------- Mobile (base): bottom drawer ---------- */
.toolbox {
  /* Open drawer height: everything left below the full-width canvas
     (screen - canvas - notch - this bar and its paddings/borders), so it
     opens right up to the canvas's bottom edge and the canvas never shrinks.
     --ratio (the format, set on the page) gives the canvas's height. Tall
     formats and short screens still get 40% of the screen; there the canvas
     scales down to make room. */
  --drawer-max: max(
    40dvh,
    calc(
      100dvh - 100vw / var(--ratio, 4 / 3) - env(safe-area-inset-top) -
        env(safe-area-inset-bottom) - 4.5rem - 3px
    )
  );
  position: relative;
  color: var(--color-primary);
  background-color: var(--color-background);
  border-top: 1px solid var(--color-muted);
  padding: 0 calc(1rem + env(safe-area-inset-right)) calc(0.75rem + env(safe-area-inset-bottom))
    calc(1rem + env(safe-area-inset-left));
}

.max-probe {
  position: absolute;
  width: 0;
  height: var(--drawer-max);
  visibility: hidden;
  pointer-events: none;
}

.drawer-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding-top: 1rem;
  /* Vertical drags here are swipes, not page scrolls. */
  touch-action: none;
}

.grip {
  position: absolute;
  top: 0.15rem;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.7rem;
  line-height: 1;
  letter-spacing: 0;
  color: var(--color-muted);
  pointer-events: none;
}

.drawer-toggle {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-height: var(--tap);
  padding: 0.4em 0;
  text-align: left;
  font: inherit;
  letter-spacing: inherit;
  color: inherit;
  background: none;
  cursor: pointer;
  user-select: none;
}

.drawer-bar .export-btn {
  flex: none;
  min-width: 6rem;
  white-space: nowrap;
}

.export-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

/* 0fr -> 1fr animates the drawer to its content height. */
.drawer-body {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.25s ease;
}

.open .drawer-body {
  grid-template-rows: 1fr;
}

.drawer-inner {
  min-height: 0;
  overflow: hidden;
}

.open .drawer-inner {
  height: var(--drawer-max);
  max-height: var(--drawer-max);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.drawer-content {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  /* Room for focus outlines inside the scroll area. */
  padding: 0.75rem 0.25rem 0.25rem;
}

.faders {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

@media (pointer: coarse) {
  .faders {
    gap: 0;
  }
}

.off {
  visibility: hidden;
}

.toggles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: var(--color-secondary);
  border: 1px solid var(--color-secondary);
}

.actions {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.desktop-export {
  display: none;
}

/* Hidden until scrolled; also beats the global hover colour in base.css. */
.drawer-inner,
.drawer-inner:hover {
  scrollbar-color: transparent transparent;
  transition: scrollbar-color 0.3s;
}

.drawer-inner.scrolling {
  scrollbar-color: var(--color-muted) transparent;
}

.drawer-inner::-webkit-scrollbar-thumb {
  background: transparent;
}

.drawer-inner.scrolling::-webkit-scrollbar-thumb {
  background: var(--color-muted);
}

@media (prefers-reduced-motion: reduce) {
  .drawer-body {
    transition: none;
  }
}

/* ---------- Landscape phone: scrollable side panel ---------- */
@media (orientation: landscape) and (max-height: 599px) {
  .toolbox {
    height: 100%;
    display: flex;
    flex-direction: column;
    border-top: none;
    border-left: 1px solid var(--color-muted);
    padding: env(safe-area-inset-top) calc(0.75rem + env(safe-area-inset-right))
      env(safe-area-inset-bottom) 0.75rem;
  }

  .drawer-bar {
    display: none;
  }

  .drawer-body {
    flex: 1;
    min-height: 0;
    grid-template-rows: 1fr;
  }

  .drawer-inner,
  .open .drawer-inner {
    height: auto;
    max-height: none;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .drawer-content {
    padding-block: 0.75rem;
  }

  .drawer-content .desktop-export {
    display: flex;
    width: 100%;
  }
}

/* ---------- Desktop: today's side panel ---------- */
@media (min-width: 900px) and (min-height: 600px) {
  /* Exactly the height it is given (the canvas's); the controls spread over
     it, and scroll inside it when they don't fit. */
  .toolbox {
    --pad: 1.5rem;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: var(--pad);
    border: 1px solid var(--color-muted);
  }

  .drawer-bar {
    display: none;
  }

  .drawer-body {
    display: block;
    flex: 1;
    min-height: 0;
  }

  /* Pushes the scrollbar just outside the panel's border; the padding puts
     the controls back. */
  .drawer-inner,
  .open .drawer-inner {
    --outside: calc(var(--pad) + 1px + 0.5rem);
    height: 100%;
    max-height: none;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    margin-right: calc(-1 * var(--outside) - 10px);
    padding-right: var(--outside);
  }

  .drawer-content {
    min-height: 100%;
    /* Room for focus outlines inside the scroll area. */
    padding: 0.25rem;
    gap: 1.5rem;
  }

  .actions {
    margin-top: auto;
  }

  .drawer-content .desktop-export {
    display: flex;
    width: 100%;
  }
}
</style>
