<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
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

defineProps({
  recording: { type: Boolean, default: false },
});
const emit = defineEmits(["export"]);

// px before a press on the drawer bar becomes a drag.
const DRAG_SLOP = 6;
// px/ms on release that decides the direction regardless of position.
const FLING_VELOCITY = 0.4;
const SETTLE_MS = 300;
const SCROLLBAR_LINGER_MS = 900;

const { settings } = useGeneratorStore();

// Portrait phones get a bottom drawer; desktop and landscape phones an open panel.
const open = ref(false);
const isPanel = ref(false);
let panelQuery = null;
const syncPanel = () => (isPanel.value = panelQuery.matches);

onMounted(() => {
  panelQuery = matchMedia(`${DESKTOP_MEDIA_QUERY}, ${LANDSCAPE_PHONE_MEDIA_QUERY}`);
  syncPanel();
  panelQuery.addEventListener("change", syncPanel);
});

const bodyHidden = computed(() => !open.value && !isPanel.value);

const body = ref(null);
let drag = null;
let swiped = false;
let settleTimer = null;

// The cap lives in CSS (--drawer-max); the probe element resolves it to px.
const maxProbe = ref(null);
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
  style.transition = "none";
  style.gridTemplateRows = "";
  style.height = "";
  void body.value.offsetHeight; // commits the change without the CSS transition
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
  // Rubber band past either end.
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
  // The finger rested before lifting: no fling.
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
  if (isPanel.value || event.target.closest(".export-btn")) return;
  const maxHeight = openHeight();
  // From where the sheet is now: it may still be settling.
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
  // On window, so a drag that leaves the bar keeps going.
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
          <LcdStepper v-model="settings.charSet" :options="CHARSETS" label="Character set" />

          <div class="faders">
            <SliderComponent
              v-model="settings.contrast"
              label="Contrast"
              :min="CONTRAST_RANGE.min"
              :max="CONTRAST_RANGE.max"
            />

            <SliderComponent
              v-model="settings.blackPoint"
              label="Black point"
              :min="BLACK_POINT_RANGE.min"
              :max="BLACK_POINT_RANGE.max"
            />

            <SliderComponent
              v-model="settings.charSize"
              label="Definition"
              :min="CHAR_SIZE_RANGE.min"
              :max="CHAR_SIZE_RANGE.max"
              inverted
            />

            <SliderComponent
              v-model="settings.glitch"
              label="Glitch"
              :min="GLITCH_RANGE.min"
              :max="GLITCH_RANGE.max"
            />

            <SliderComponent
              v-model="settings.depth"
              :class="{ off: !settings.relief }"
              :inert="!settings.relief"
              label="3D Depth"
              :min="DEPTH_RANGE.min"
              :max="DEPTH_RANGE.max"
            />
          </div>

          <SegmentedControl v-model="settings.format" :options="FORMATS" label="Format" />

          <div class="toggles" role="group" aria-label="Effects">
            <ToggleSwitch v-model="settings.invert" label="Invert" />
            <ToggleSwitch v-model="settings.stretch" label="Stretch" />
            <ToggleSwitch v-model="settings.scale" label="Scale" />
            <ToggleSwitch v-model="settings.color" label="Color" />
            <ToggleSwitch v-model="settings.relief" label="3D" latch />
            <ToggleSwitch v-model="settings.motion" label="FX Motion" />
          </div>

          <div class="actions">
            <slot name="actions" />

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
.toolbox {
  /* Open: all the height below the full-width canvas (screen - canvas - insets
     - bar), at least 40% of the screen; past that, the canvas scales down. */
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

@media (min-width: 900px) and (min-height: 600px) {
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

  /* The scrollbar sits just outside the panel's border. */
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
