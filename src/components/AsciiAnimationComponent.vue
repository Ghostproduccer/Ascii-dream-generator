<script setup>
import { computed } from "vue";
import { useTicker } from "@/composables/useTicker";

const props = defineProps({
  frames: { type: Array, required: true },
  interval: { type: Number, default: 200 },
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
.ascii-container {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

pre {
  font-family: monospace;
  line-height: 1.1;
  font-size: clamp(12px, 4vw, var(--font-size-base));
}
</style>
