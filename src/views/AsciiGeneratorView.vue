<script setup>
import { ref } from "vue";
import { storeToRefs } from "pinia";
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
    <div class="canvas">
      <AsciiGeneratorSketch
        ref="sketchRef"
        :image="imageUrl"
        :brightness-threshold="brightnessThreshold"
        :invert="invert"
        :char-size="charSize"
        :char-set="charSet"
      />
      <label class="custom-file-upload">
        Choose an image
        <input type="file" accept="image/*" @change="onFileChange" />
      </label>
    </div>
    <div class="toolbox">
      <ToolBox @download="onDownload" />
    </div>
  </main>
</template>

<style scoped>
.layout {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: center;
  gap: 2rem;
  padding: 2rem;
}

.canvas {
  flex: 1 1 auto;
  max-width: 70%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.toolbox {
  width: 20rem;
}

.custom-file-upload {
  border: 1px solid var(--color-primary);
  padding: 0.4rem 1rem;
  cursor: pointer;
  display: inline-block;
}

.custom-file-upload:hover {
  color: var(--color-background);
  font-weight: bold;
  background: var(--color-muted);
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
</style>
