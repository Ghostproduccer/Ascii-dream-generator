<script setup>
import { ref } from "vue";
import { storeToRefs } from "pinia";
import asciiDreams from "@/assets/images/asciiDreams.svg";
import AsciiGeneratorSketch from "@/components/AsciiGeneratorSketch.vue";
import ToolBox from "@/components/Toolbox/ToolBox.vue";
import { useGeneratorStore } from "@/stores/generatorStore";

const store = useGeneratorStore();
const { imageUrl, brightnessThreshold, invert, charSize, charSet } = storeToRefs(store);
const sketchRef = ref(null);

const onFileChange = (event) => {
  const file = event.target.files?.[0];
  if (file) store.setImageFile(file);
  event.target.value = ""; // allows re-selecting the same file
};

const onDownload = (format) => sketchRef.value?.download(format);
</script>

<template>
  <main class="layout">
    <!-- Mobile only; desktop shows the logo inside the toolbox -->
    <header class="mobile-header">
      <img class="mobile-logo" :src="asciiDreams" alt="ASCII Dreams Logo" />
    </header>

    <div class="stage">
      <div class="canvas">
        <AsciiGeneratorSketch
          ref="sketchRef"
          :image="imageUrl"
          :brightness-threshold="brightnessThreshold"
          :invert="invert"
          :char-size="charSize"
          :char-set="charSet"
        />
        <label class="custom-file-upload desktop-upload">
          Choose an image
          <input type="file" accept="image/*" @change="onFileChange" />
        </label>
      </div>
    </div>

    <div class="toolbox-slot">
      <ToolBox @download="onDownload">
        <template #actions>
          <label class="custom-file-upload mobile-upload">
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
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
}

.mobile-header {
  flex: none;
  display: flex;
  justify-content: center;
  padding: calc(0.75rem + env(safe-area-inset-top)) 1rem 0;
}

.mobile-logo {
  height: 2rem;
  width: auto;
  opacity: 0.8;
}

/* Takes all the height left; the canvas fits inside it as a square. When the
   drawer opens, this shrinks and the canvas scales down instead of being covered. */
.stage {
  flex: 1;
  min-height: 0;
  container-type: size;
  display: grid;
  place-items: center;
}

.canvas {
  width: max(0px, calc(min(100cqw, 100cqh) - 2rem));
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
  display: inline-block;
}

/* After .custom-file-upload so it wins the cascade. */
.desktop-upload {
  display: none;
}

.mobile-upload {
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

  .mobile-header {
    display: none;
  }

  .toolbox-slot {
    width: min(20rem, 45%);
  }
}

/* ---------- Desktop: canvas and toolbox side by side, as before ---------- */
@media (min-width: 900px) and (min-height: 600px) {
  .layout {
    flex-direction: row;
    align-items: flex-start;
    justify-content: center;
    gap: 2rem;
    padding: 2rem;
    height: auto;
    overflow: visible;
    overscroll-behavior: auto;
  }

  .mobile-header,
  .mobile-upload {
    display: none;
  }

  .stage {
    flex: 1 1 auto;
    max-width: 70%;
    container-type: normal;
    display: block;
  }

  .canvas {
    width: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }

  .desktop-upload {
    display: inline-block;
  }

  .toolbox-slot {
    width: 20rem;
  }
}
</style>
