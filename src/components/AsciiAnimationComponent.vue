<script setup>
import { computed } from "vue";
import { useTicker } from "@/composables/useTicker";

const props = defineProps({
  frames: { type: Array, required: true },
  interval: { type: Number, default: 200 }, // ms
});

const tick = useTicker(() => props.interval);
const currentFrame = computed(() => props.frames[tick.value % props.frames.length]);
</script>

<template>
  <div class="ascii-container">
    <pre>{{ currentFrame }}</pre>
  </div>
</template>

<style scoped>
pre {
  font-family: monospace;
  white-space: pre;
  line-height: 1.1;
  /* Keeps the 21-char frames inside very narrow screens. */
  font-size: clamp(12px, 4vw, var(--font-size-base));
}
.ascii-container {
  font-family: monospace;
  white-space: pre;
  display: flex;
  align-content: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
</style>
