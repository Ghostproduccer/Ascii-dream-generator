<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import {
  BLACK_POINT_RANGE,
  CHAR_SIZE_RANGE,
  CHARSETS,
  CONTRAST_RANGE,
  DEFAULT_SETTINGS,
  DESKTOP_MEDIA_QUERY,
  DOWNLOAD_FORMATS,
  GLITCH_RANGE,
  LANDSCAPE_PHONE_MEDIA_QUERY,
  MOTIONS,
  TONES_ALL,
  TONES_MIN,
} from "@/constants";
import { useGeneratorStore } from "@/stores/generatorStore";
import { useMediaQuery } from "@/composables/useMediaQuery";
import LcdStepper from "./LcdStepper.vue";
import LedButton from "./LedButton.vue";
import RackFader from "./RackFader.vue";

// Movement (px) before a press on the drawer bar becomes a drag instead of a tap.
const DRAG_SLOP = 6;
// Release speed (px/ms) that decides the direction regardless of position.
const FLING_VELOCITY = 0.4;
const SETTLE_MS = 300;

const props = defineProps({
  // "loop" | "file" | "live" while a video records, else null.
  recordingKind: { type: String, default: null },
  progress: { type: Number, default: 0 }, // 0..1 through a whole-video recording
  // "image" | "video" | "webcam" | null: what REC will record.
  mediaKind: { type: String, default: null },
});

const emit = defineEmits(["download", "stop-recording", "fullscreen"]);

const { contrast, blackPoint, tones, invert, stretch, charSize, charSet, glitch, motion } =
  storeToRefs(useGeneratorStore());

// Tones runs from 2 to the charset's glyph count; the top stores TONES_ALL, so
// "every glyph" carries over to a charset of any size.
const glyphCount = computed(() => Math.max(TONES_MIN + 1, Array.from(charSet.value).length));
const tonesFader = computed({
  get: () => Math.min(tones.value, glyphCount.value),
  set: (v) => (tones.value = v >= glyphCount.value ? TONES_ALL : v),
});

// ---- Modules: shown stacked in the side panel, one at a time (tabs) in the drawer ----
const MODULES = [
  { id: "source", name: "Source" },
  { id: "tone", name: "Tone" },
  { id: "chars", name: "Chars" },
  { id: "motion", name: "Motion" },
  { id: "out", name: "Save" },
];
const tab = ref("tone");

// Portrait phones: a bottom drawer. Desktop and landscape phones: an always-open panel.
const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
const isLandscapePhone = useMediaQuery(LANDSCAPE_PHONE_MEDIA_QUERY);
const isPanel = computed(() => isDesktop.value || isLandscapePhone.value);
const faderOrientation = computed(() => (isDesktop.value ? "vertical" : "horizontal"));
const open = ref(false);

// Closed drawer: keep its controls out of the tab order and accessibility tree.
const bodyHidden = computed(() => !open.value && !isPanel.value);
const moduleVisible = (id) => isPanel.value || tab.value === id;

// ---- Output: the REC button follows the recording state ----
const recording = computed(() => props.recordingKind !== null);
const recLabel = computed(() => {
  switch (props.recordingKind) {
    case "live":
      return "■ Stop rec";
    case "file":
      return `Rec ${Math.round(props.progress * 100)}%`;
    case "loop":
      return "Rec…";
    default:
      return "Rec video";
  }
});
const recHint = computed(() => {
  switch (props.mediaKind) {
    case "webcam":
      return "Records until you press stop";
    case "video":
      return "Records the whole video";
    default:
      return "Records one seamless 4s loop";
  }
});
const stillFormats = DOWNLOAD_FORMATS.filter((f) => f.value !== "video");

const onRec = () => {
  if (props.recordingKind === "live") emit("stop-recording");
  else if (!recording.value) emit("download", "video");
};

// ---- Browser fullscreen (side panel header) ----
const canFullscreen = typeof document !== "undefined" && !!document.fullscreenEnabled;
const isFullscreen = ref(false);
const syncFullscreen = () => (isFullscreen.value = !!document.fullscreenElement);

onMounted(() => document.addEventListener("fullscreenchange", syncFullscreen));

// ---- Motion radio group: arrow keys move the choice, like native radios ----
function onMotionKeydown(event) {
  const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  const i = MOTIONS.findIndex((m) => m.value === motion.value);
  const next = (i + keys[event.key] + MOTIONS.length) % MOTIONS.length;
  motion.value = MOTIONS[next].value;
  event.currentTarget.querySelectorAll("[role=radio]")[next]?.focus();
}

// ---- Drawer tabs: arrow keys move between tabs ----
function onTabsKeydown(event) {
  const keys = { ArrowLeft: -1, ArrowRight: 1 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  const i = MODULES.findIndex((m) => m.id === tab.value);
  const next = (i + keys[event.key] + MODULES.length) % MODULES.length;
  tab.value = MODULES[next].id;
  event.currentTarget.querySelectorAll("[role=tab]")[next]?.focus();
}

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
  if (!current?.moving) return; // a tap: the tab's click handler acts

  swiped = true; // the click that may follow must not act too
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
  if (isPanel.value) return;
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

const setOpen = (value) => {
  clearTimeout(settleTimer);
  clearBodyStyle();
  open.value = value;
};

// A tab opens the drawer on its module; the open module's tab closes it.
const onTabClick = (id) => {
  if (swiped) {
    swiped = false;
    return;
  }
  if (open.value && tab.value === id) return setOpen(false);
  tab.value = id;
  if (!open.value) setOpen(true);
};

// The grip toggles too (and is the drag handle's visible affordance).
const onGripClick = () => {
  if (swiped) {
    swiped = false;
    return;
  }
  setOpen(!open.value);
};

onBeforeUnmount(() => {
  document.removeEventListener("fullscreenchange", syncFullscreen);
  removeWindowListeners();
  clearTimeout(settleTimer);
});
</script>

<template>
  <section class="toolbox" :class="{ open }" aria-label="Controls">
    <span ref="maxProbe" class="max-probe" aria-hidden="true"></span>

    <!-- Side panel header -->
    <header class="rack-head">
      <span class="head-label">Controls</span>
      <button
        v-if="canFullscreen"
        type="button"
        class="rack-btn icon"
        :aria-label="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'"
        :title="isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'"
        @click="emit('fullscreen')"
      >
        {{ isFullscreen ? "✕" : "⛶" }}
      </button>
    </header>

    <!-- Drawer bar (portrait phones): grip + module tabs -->
    <div class="drawer-bar" @pointerdown="onPointerDown">
      <button
        type="button"
        class="grip"
        :aria-expanded="open"
        aria-controls="toolbox-body"
        :aria-label="open ? 'Close controls' : 'Open controls'"
        @click="onGripClick"
      >
        <span aria-hidden="true"></span>
      </button>
      <div class="tabs" role="tablist" aria-label="Control modules" @keydown="onTabsKeydown">
        <button
          v-for="m in MODULES"
          :id="`tab-${m.id}`"
          :key="m.id"
          type="button"
          class="tab"
          role="tab"
          :aria-selected="tab === m.id"
          :aria-controls="`module-${m.id}`"
          :tabindex="tab === m.id ? 0 : -1"
          @click="onTabClick(m.id)"
        >
          {{ m.name }}
          <span v-if="m.id === 'out' && recording" class="tab-led" aria-label="recording"></span>
        </button>
      </div>
    </div>

    <div id="toolbox-body" ref="body" class="drawer-body" :inert="bodyHidden">
      <div class="drawer-inner">
        <div class="rack">
          <!-- 01 SOURCE -->
          <section
            v-show="moduleVisible('source')"
            id="module-source"
            class="module"
            :role="isPanel ? 'region' : 'tabpanel'"
            :aria-labelledby="isPanel ? 'head-source' : 'tab-source'"
          >
            <h2 id="head-source" class="module-head">Source</h2>
            <slot name="source" />
          </section>

          <!-- 02 TONE -->
          <section
            v-show="moduleVisible('tone')"
            id="module-tone"
            class="module"
            :role="isPanel ? 'region' : 'tabpanel'"
            :aria-labelledby="isPanel ? 'head-tone' : 'tab-tone'"
          >
            <h2 id="head-tone" class="module-head">Tone</h2>
            <div class="faders" :class="faderOrientation">
              <RackFader
                v-model="contrast"
                label="Contrast"
                :min="CONTRAST_RANGE.min"
                :max="CONTRAST_RANGE.max"
                :default-value="DEFAULT_SETTINGS.contrast"
                :orientation="faderOrientation"
              />
              <RackFader
                v-model="blackPoint"
                label="Black"
                :min="BLACK_POINT_RANGE.min"
                :max="BLACK_POINT_RANGE.max"
                :default-value="DEFAULT_SETTINGS.blackPoint"
                :orientation="faderOrientation"
              />
              <!-- Fewer tones than the charset has: dithered between them. -->
              <RackFader
                v-model="tonesFader"
                label="Tones"
                :min="TONES_MIN"
                :max="glyphCount"
                :default-value="glyphCount"
                :orientation="faderOrientation"
              />
            </div>
            <div class="pair">
              <LedButton label="Invert" :on="invert" @press="invert = !invert" />
              <!-- On (default): stretched to fill the canvas; off: the whole image fits. -->
              <LedButton label="Stretch" :on="stretch" @press="stretch = !stretch" />
            </div>
          </section>

          <!-- 03 CHARS -->
          <section
            v-show="moduleVisible('chars')"
            id="module-chars"
            class="module"
            :role="isPanel ? 'region' : 'tabpanel'"
            :aria-labelledby="isPanel ? 'head-chars' : 'tab-chars'"
          >
            <h2 id="head-chars" class="module-head">Chars</h2>
            <LcdStepper v-model="charSet" :options="CHARSETS" label="Character set" />
            <RackFader
              v-model="charSize"
              label="Definition"
              :min="CHAR_SIZE_RANGE.min"
              :max="CHAR_SIZE_RANGE.max"
              :default-value="DEFAULT_SETTINGS.charSize"
              orientation="horizontal"
              inverted
            />
          </section>

          <!-- 04 MOTION -->
          <section
            v-show="moduleVisible('motion')"
            id="module-motion"
            class="module"
            :role="isPanel ? 'region' : 'tabpanel'"
            :aria-labelledby="isPanel ? 'head-motion' : 'tab-motion'"
          >
            <h2 id="head-motion" class="module-head">Motion</h2>
            <RackFader
              v-model="glitch"
              label="Glitch"
              :min="GLITCH_RANGE.min"
              :max="GLITCH_RANGE.max"
              :default-value="DEFAULT_SETTINGS.glitch"
              orientation="horizontal"
            />
            <div class="triple" role="radiogroup" aria-label="Motion" @keydown="onMotionKeydown">
              <LedButton
                v-for="m in MOTIONS"
                :key="m.value"
                :label="m.name"
                :on="motion === m.value"
                radio
                @press="motion = m.value"
              />
            </div>
          </section>

          <!-- 05 OUTPUT -->
          <section
            v-show="moduleVisible('out')"
            id="module-out"
            class="module"
            :role="isPanel ? 'region' : 'tabpanel'"
            :aria-labelledby="isPanel ? 'head-out' : 'tab-out'"
          >
            <h2 id="head-out" class="module-head">Save</h2>
            <div class="formats">
              <button
                v-for="f in stillFormats"
                :key="f.value"
                type="button"
                class="rack-btn"
                :disabled="recording"
                :aria-label="`Save ${f.name}`"
                @click="emit('download', f.value)"
              >
                {{ f.name }}
              </button>
            </div>
            <button
              type="button"
              class="rack-btn rec"
              :class="{ active: recording }"
              :disabled="recording && recordingKind !== 'live'"
              @click="onRec"
            >
              <span class="rec-led" aria-hidden="true"></span>{{ recLabel }}
            </button>
            <p class="hint">{{ recHint }}</p>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ---------- Mobile (base): bottom drawer with module tabs ---------- */
.toolbox {
  /* Open drawer height: everything left below the full-width 4:3 canvas
     (screen - canvas - notch - this bar and its paddings/borders), so it
     opens right up to the canvas's bottom edge and the canvas never shrinks.
     Short screens still get a usable 8rem. */
  --drawer-max: max(
    8rem,
    calc(100dvh - 75vw - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 4.5rem - 3px)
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

.rack-head {
  display: none;
}

.drawer-bar {
  position: relative;
  padding-top: 1rem;
  /* Vertical drags here are swipes, not page scrolls. */
  touch-action: none;
}

.grip {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 4rem;
  height: 1rem;
  padding: 0;
  display: grid;
  place-items: center;
  background: none;
  cursor: pointer;
}

.grip span {
  width: 2.25rem;
  height: 3px;
  background: var(--color-secondary);
}

.tabs {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  border: 1px solid var(--color-muted);
}

.tab {
  position: relative;
  min-height: var(--tap);
  padding: 0 0.25rem;
  font: inherit;
  font-size: 0.8rem;
  letter-spacing: inherit;
  color: var(--color-muted);
  background: none;
  border-left: 1px solid var(--color-muted);
  cursor: pointer;
  user-select: none;
}

.tab:first-child {
  border-left: none;
}

/* The open module: inverted, like the original buttons' hover. */
.open .tab[aria-selected="true"] {
  color: var(--color-background);
  font-weight: bold;
  background: var(--color-muted);
}

.tab-led {
  position: absolute;
  top: 0.4rem;
  right: 0.4rem;
  width: 0.4rem;
  height: 0.4rem;
  background: var(--color-accent);
  animation: blink 1s steps(1) infinite;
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

.rack {
  display: flex;
  flex-direction: column;
  /* Room for focus outlines inside the scroll area. */
  padding: 1rem 0.25rem 0.25rem;
}

/* ---------- Modules ---------- */
.module {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

/* In the drawer the tab names the module; the heading is for the side panel. */
.module-head {
  display: none;
  font-family: sans-serif;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: normal;
  color: var(--color-primary);
}

.faders {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.triple {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}

.formats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.5rem;
}

.formats .rack-btn {
  justify-content: center;
}

.rec {
  justify-content: center;
  gap: 0.6rem;
}

.rec-led {
  width: 0.55rem;
  height: 0.55rem;
  background: var(--color-accent);
  opacity: 0.55;
}

.rec.active {
  color: var(--color-primary);
  border-color: var(--color-accent);
}

.rec.active .rec-led {
  opacity: 1;
  animation: blink 1s steps(1) infinite;
}

.rec:disabled.active {
  opacity: 1;
}

.hint {
  margin-top: -0.4rem;
  font-size: 0.7rem;
  color: var(--color-muted);
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

@media (prefers-reduced-motion: reduce) {
  .drawer-body {
    transition: none;
  }

  .tab-led,
  .rec.active .rec-led {
    animation: none;
  }
}

/* ---------- Side panel (landscape phone, desktop): every module stacked ---------- */
@media (orientation: landscape) and (max-height: 599px),
  (min-width: 900px) and (min-height: 600px) {
  .toolbox {
    height: 100%;
    display: flex;
    flex-direction: column;
    border-top: none;
  }

  .rack-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 1rem;
  }

  .head-label {
    font-size: 0.8rem;
    color: var(--color-muted);
  }

  .rack-head .icon {
    width: 2rem;
    min-height: 2rem;
    padding: 0;
    justify-content: center;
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

  .rack {
    gap: 1.4rem;
    padding: 1rem 0.25rem 0.25rem;
  }

  .module-head {
    display: flex;
  }
}

/* Landscape phone: a narrow strip along the right. */
@media (orientation: landscape) and (max-height: 599px) {
  .toolbox {
    border-left: 1px solid var(--color-muted);
    padding: calc(0.75rem + env(safe-area-inset-top)) calc(0.75rem + env(safe-area-inset-right))
      env(safe-area-inset-bottom) 0.75rem;
  }
}

/* ---------- Desktop: the rack beside the canvas, as tall as it ---------- */
@media (min-width: 900px) and (min-height: 600px) {
  .toolbox {
    padding: 2rem;
    border: 1px solid var(--color-muted);
  }

  /* Three vertical faders side by side; shorter on short windows. */
  .faders.vertical {
    --fader-h: clamp(4.5rem, 100dvh - 40rem, 9.5rem);
    flex-direction: row;
    justify-content: space-around;
    padding: 0.25rem 0;
  }

  .formats {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
