<script setup>
import { storeToRefs } from "pinia";
import asciiDreams from "@/assets/images/asciiDreams.svg";
import { CHAR_SIZE_RANGE, DOWNLOAD_FORMATS, THRESHOLD_RANGE } from "@/constants";
import { useGeneratorStore } from "@/stores/generatorStore";
import CharSelect from "./CharSelect.vue";
import DropdownMenu from "./DropdownMenu.vue";
import InvertToggle from "./InvertToggle.vue";
import SliderComponent from "./SliderComponent.vue";

const emit = defineEmits(["download"]);

const { brightnessThreshold, invert, charSize, charSet } = storeToRefs(useGeneratorStore());
</script>

<template>
  <div class="toolbox">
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

    <DropdownMenu
      :options="DOWNLOAD_FORMATS"
      placeholder="Download ⬇"
      label="Download"
      @select="emit('download', $event)"
    />
  </div>
</template>

<style scoped>
.logo-container {
  display: flex;
  width: 100%;
  margin-bottom: 1.5rem;
}

.logo {
  width: 100%;
  opacity: 0.8;
  height: auto;
}

.toolbox {
  color: var(--color-primary);
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 2rem;
  border: 1px solid var(--color-muted);
  background-color: var(--color-background);
}
</style>
