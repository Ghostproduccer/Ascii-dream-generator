<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import asciiDreams from "@/assets/images/asciiDreams.svg";
import {
  CHAR_SIZE_RANGE,
  DESKTOP_MEDIA_QUERY,
  DOWNLOAD_FORMATS,
  LANDSCAPE_PHONE_MEDIA_QUERY,
  THRESHOLD_RANGE,
} from "@/constants";
import { useGeneratorStore } from "@/stores/generatorStore";
import CharSelect from "./CharSelect.vue";
import DropdownMenu from "./DropdownMenu.vue";
import InvertToggle from "./InvertToggle.vue";
import SliderComponent from "./SliderComponent.vue";

// Vertical drag (px) on the drawer bar that counts as a swipe rather than a tap.
const SWIPE_THRESHOLD = 30;

const emit = defineEmits(["download"]);

const { brightnessThreshold, invert, charSize, charSet } = storeToRefs(useGeneratorStore());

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

let startY = null;
let swiped = false;

const onPointerUp = (event) => {
  if (startY === null) return;
  const deltaY = event.clientY - startY;
  startY = null;
  if (Math.abs(deltaY) > SWIPE_THRESHOLD) {
    open.value = deltaY < 0; // up opens, down closes
    swiped = true; // the click that may follow must not toggle it back
  }
};

const onPointerCancel = () => (startY = null);

const removeWindowListeners = () => {
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerCancel);
};

const onPointerDown = (event) => {
  swiped = false;
  // The Save menu handles its own taps.
  if (event.target.closest(".save-menu")) return;
  startY = event.clientY;
  // On window, so a swipe that ends outside the bar still counts.
  removeWindowListeners();
  window.addEventListener("pointerup", onPointerUp, { once: true });
  window.addEventListener("pointercancel", onPointerCancel, { once: true });
};

const onToggleClick = () => {
  if (swiped) {
    swiped = false;
    return;
  }
  open.value = !open.value;
};

onBeforeUnmount(() => {
  panelQuery?.removeEventListener("change", syncPanel);
  removeWindowListeners();
});
</script>

<template>
  <section class="toolbox" :class="{ open }" aria-label="Controls">
    <!-- Mobile only -->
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
      <DropdownMenu
        class="save-menu"
        :options="DOWNLOAD_FORMATS"
        placeholder="Save ⬇"
        label="Save"
        placement="up"
        @select="emit('download', $event)"
      />
    </div>

    <div id="toolbox-body" class="drawer-body" :inert="bodyHidden">
      <div class="drawer-inner">
        <div class="drawer-content">
          <!-- Desktop only; mobile shows the logo in the page header -->
          <div class="logo-container">
            <img class="logo" :src="asciiDreams" alt="ASCII Dreams Logo" />
          </div>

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

          <CharSelect v-model="charSet" />
          <InvertToggle v-model="invert" />

          <slot name="actions" />

          <!-- Desktop only; mobile uses the Save menu in the drawer bar -->
          <DropdownMenu
            class="desktop-download"
            :options="DOWNLOAD_FORMATS"
            placeholder="Download ⬇"
            label="Download"
            @select="emit('download', $event)"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ---------- Mobile (base): bottom drawer ---------- */
.toolbox {
  color: var(--color-primary);
  background-color: var(--color-background);
  border-top: 1px solid var(--color-muted);
  padding: 0 calc(1rem + env(safe-area-inset-right)) calc(0.75rem + env(safe-area-inset-bottom))
    calc(1rem + env(safe-area-inset-left));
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

.drawer-bar .save-menu {
  flex: none;
  width: auto;
  min-width: 6rem;
  white-space: nowrap;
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
  max-height: 50dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.drawer-content {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  /* Room for focus outlines inside the scroll area. */
  padding: 0.75rem 0.25rem 0.25rem;
}

.logo-container,
.desktop-download {
  display: none;
}

/* Inside the scrollable drawer an absolute list would be clipped: open it in place. */
@media not all and (min-width: 900px) and (min-height: 600px) {
  .drawer-content :deep(.dropdown-list) {
    position: static;
    width: auto;
    border: none;
    border-top: 1px solid var(--color-muted);
    box-shadow: none;
  }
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
    max-height: none;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .drawer-content {
    padding-block: 0.75rem;
  }

  .logo-container {
    display: flex;
    justify-content: center;
  }

  .logo-container .logo {
    width: auto;
    max-width: 100%;
    height: 2.5rem;
  }

  .drawer-content .desktop-download {
    display: block;
  }
}

/* ---------- Desktop: today's side panel ---------- */
@media (min-width: 900px) and (min-height: 600px) {
  .toolbox {
    padding: 2rem;
    border: 1px solid var(--color-muted);
  }

  .drawer-bar {
    display: none;
  }

  .drawer-body {
    display: block;
  }

  .drawer-inner,
  .open .drawer-inner {
    max-height: none;
    overflow: visible;
  }

  .drawer-content {
    gap: 1rem;
    padding: 0;
  }

  .logo-container {
    display: flex;
    width: 100%;
    margin-bottom: 1.5rem;
  }

  .drawer-content .desktop-download {
    display: block;
  }
}

.logo {
  width: 100%;
  opacity: 0.8;
  height: auto;
}
</style>
