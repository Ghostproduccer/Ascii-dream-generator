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

const handleClickUpload = () => fileInput.value?.click();

const handleFileSelect = (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  store.setImageFile(file);
  router.push("/generate");
};
</script>

<template>
  <div class="landing-container">
    <AsciiBackground />

    <AsciiAnimationComponent :frames="frames" :interval="300" />

    <p>⊹₊˚‧ Drop or upload your image! ‧˚₊⊹</p>

    <ButtonComponent class="upload-btn" variant="primary" size="md" @click="handleClickUpload">
      Upload
    </ButtonComponent>
    <input ref="fileInput" type="file" accept="image/*" @change="handleFileSelect" />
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
input[type="file"] {
  display: none;
}
</style>
