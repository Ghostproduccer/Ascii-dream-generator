import { defineStore } from "pinia";
import { ref } from "vue";
import { DEFAULT_SETTINGS } from "@/constants";

export const useGeneratorStore = defineStore("generator", () => {
  const imageUrl = ref(null);
  const brightnessThreshold = ref(DEFAULT_SETTINGS.brightnessThreshold);
  const invert = ref(DEFAULT_SETTINGS.invert);
  const charSize = ref(DEFAULT_SETTINGS.charSize);
  const charSet = ref(DEFAULT_SETTINGS.charSet);
  const glitch = ref(DEFAULT_SETTINGS.glitch);
  const animate = ref(DEFAULT_SETTINGS.animate);

  function setImageFile(file) {
    if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
    imageUrl.value = URL.createObjectURL(file);
  }

  return {
    imageUrl,
    brightnessThreshold,
    invert,
    charSize,
    charSet,
    glitch,
    animate,
    setImageFile,
  };
});
