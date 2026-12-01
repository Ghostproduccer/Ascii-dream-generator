<script setup>
import { ref } from "vue";
import { storeToRefs } from "pinia";
import AsciiGeneratorSketch from "@/components/AsciiGeneratorSketch.vue";
import ToolBox from "@/components/Toolbox/ToolBox.vue";
import { useGeneratorStore } from "@/stores/generatorStore";

const store = useGeneratorStore();
const { imageUrl, brightnessThreshold, invert, stretch, charSize, charSet, glitch, motion } =
  storeToRefs(store);
const sketchRef = ref(null);

const onFileChange = (event) => {
  const file = event.target.files?.[0];
  if (file) store.setImageFile(file);
  event.target.value = ""; // allows re-selecting the same file
};

const onDownload = (format) => sketchRef.value?.download(format);

// ---- Drag & drop an image anywhere on the page; the canvas shows the target ----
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
  const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith("image/"));
  if (file) store.setImageFile(file);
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
          :image="imageUrl"
          :brightness-threshold="brightnessThreshold"
          :invert="invert"
          :stretch="stretch"
          :glitch="glitch"
          :motion="motion"
          :char-size="charSize"
          :char-set="charSet"
        />
        <div v-if="dragging" class="drop-hint" aria-hidden="true">Drop your image</div>
      </div>
    </div>

    <div class="toolbox-slot">
      <ToolBox :recording="sketchRef?.recording ?? false" @download="onDownload">
        <template #actions>
          <label class="custom-file-upload">
            New image
            <input type="file" accept="image/*" @change="onFileChange" />
          </label>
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

.toolbox-slot {
  flex: none;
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
