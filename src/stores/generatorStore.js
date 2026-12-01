import { defineStore } from "pinia";
import { ref } from "vue";
import { DEFAULT_SETTINGS } from "@/constants";

export const useGeneratorStore = defineStore("generator", () => {
  const imageUrl = ref(null);
  const brightnessThreshold = ref(DEFAULT_SETTINGS.brightnessThreshold);
  const invert = ref(DEFAULT_SETTINGS.invert);
  const stretch = ref(DEFAULT_SETTINGS.stretch);
  const charSize = ref(DEFAULT_SETTINGS.charSize);
  const charSet = ref(DEFAULT_SETTINGS.charSet);
  const glitch = ref(DEFAULT_SETTINGS.glitch);
  const motion = ref(DEFAULT_SETTINGS.motion);

  function setImageFile(file) {
    if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
    imageUrl.value = URL.createObjectURL(file);
  }

  return {
    imageUrl,
    brightnessThreshold,
    invert,
    stretch,
    charSize,
    charSet,
    glitch,
    motion,
    setImageFile,
  };
});
