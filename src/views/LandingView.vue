<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import AsciiAnimationComponent from "@/components/AsciiAnimationComponent.vue";
import AsciiBackground from "@/components/AsciiBackground.vue";
import ButtonComponent from "@/components/ButtonComponent.vue";
import { useGeneratorStore } from "@/stores/generatorStore";

const frames = [
  `   ▄▀▀▀▄▄▄▄▄▄▄▀▀▀▄
   █▒▒░░░░░░░░░▒▒█
    █░░█░░░░░█░░█
 ▄▄  █░░░▀█▀░░░█  ▄▄
█░░█ ▀▄░░░░░░░▄▀ █░░█`,

  `   ▄▀▀▀▄▄▄▄▄▄▄▀▀▀▄
   █▒▒░░░░░░░░░▒▒█
 ▄▄ █░░█░░░░░█░░█ ▄▄
█░░█ █░░░▀█▀░░░█ █░░█
 ▀▀  ▀▄░░░░░░░▄▀   ▀▀`,

  `   ▄▀▀▀▄▄▄▄▄▄▄▀▀▀▄
 ▄▄█▒▒░░░░░░░░░▒▒█▄▄
█░░██░█░░░░░█░░░██░░█
 ▀▀  █░░░▀█▀░░░█  ▀▀
     ▀▄░░░░░░░▄▀`,

  `   ▄▀▀▀▄▄▄▄▄▄▄▀▀▀▄
   █▒▒░░░░░░░░░▒▒█
 ▄▄ █░░█░░░░░█░░█ ▄▄
█░░█ █░░░▀█▀░░░█ █░░█
 ▀▀  ▀▄░░░░░░░▄▀   ▀▀`,
];

const router = useRouter();
const store = useGeneratorStore();
const fileInput = ref(null);
const webcamError = ref("");

const handleClickUpload = () => fileInput.value?.click();

const handleFileSelect = (event) => {
  const file = event.target.files?.[0];
  event.target.value = ""; // allows re-selecting the same file
  if (file && store.setFile(file)) router.push("/generate");
};

// Straight from the tap: browsers want a user gesture to open the camera.
const handleWebcam = async () => {
  try {
    await store.startWebcam();
    router.push("/generate");
  } catch (e) {
    console.error("Webcam error:", e);
    webcamError.value = "Camera not available";
  }
};
</script>

<template>
  <div class="landing-container">
    <AsciiBackground />

    <AsciiAnimationComponent :frames="frames" :interval="300" />

    <p>⊹₊˚‧ Upload an image or video, or use your webcam! ‧˚₊⊹</p>

    <div class="actions">
      <ButtonComponent class="upload-btn" variant="primary" size="md" @click="handleClickUpload">
        Upload
      </ButtonComponent>
      <ButtonComponent class="upload-btn" variant="secondary" size="md" @click="handleWebcam">
        Webcam
      </ButtonComponent>
    </div>
    <p v-if="webcamError" class="error" role="alert">{{ webcamError }}</p>
    <input ref="fileInput" type="file" accept="image/*,video/*" @change="handleFileSelect" />
  </div>
</template>

<style scoped>
.landing-container {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: calc(1rem + env(safe-area-inset-top)) calc(1rem + env(safe-area-inset-right))
    calc(1rem + env(safe-area-inset-bottom)) calc(1rem + env(safe-area-inset-left));
}

@media (pointer: coarse) {
  .landing-container .upload-btn {
    padding-inline: 2.5rem;
  }
}

/* Desktop: #app centres and pads the page. */
@media (min-width: 900px) and (min-height: 600px) {
  .landing-container {
    min-height: 0;
    padding: 0;
  }
}
p {
  margin: 0.25rem 0.5rem 1rem 0.5rem;
  font-size: 1rem;
  color: var(--color-primary);
  text-align: center;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

p.error {
  margin-top: 0.75rem;
  font-size: 0.85rem;
  color: var(--color-danger);
}

input[type="file"] {
  display: none;
}
</style>
