<script setup>
import { computed } from "vue";
import { useTicker } from "@/composables/useTicker";

// Single UTF-16 units only, so string indexing is safe.
const SYMBOLS = "▚▦▂┐▗▣▄▌┤▅▇└░┬▧▁┘▖▞│▢▤▓▝▨┴□▀┼■─▐├┌▃═▩▘";
const SYMBOL_COUNT = 80;
const FRAME_INTERVAL = 100;

const random = (min, max) => min + Math.random() * (max - min);

const symbolStyles = Array.from({ length: SYMBOL_COUNT }, () => ({
  top: `${random(0, 100)}vh`,
  left: `${random(0, 100)}vw`,
  fontSize: `${random(3, 13)}px`,
  animationDuration: `${random(25, 35)}s`,
  animationDelay: `${random(0, 5)}s`,
  color: `color-mix(in srgb, var(--color-primary) ${Math.round(random(5, 45))}%, transparent)`,
}));

const tick = useTicker(FRAME_INTERVAL);
const currentSymbol = computed(() => SYMBOLS[tick.value % SYMBOLS.length]);
</script>

<template>
  <div class="ascii-background" aria-hidden="true">
    <span v-for="(style, i) in symbolStyles" :key="i" class="symbol" :style="style">
      {{ currentSymbol }}
    </span>
  </div>
</template>

<style scoped>
.ascii-background {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: -1;
  overflow: hidden;
  contain: strict;
}

.symbol {
  position: absolute;
  font-family: monospace;
  line-height: 1.1;
  animation: float linear infinite;
}

@keyframes float {
  0% {
    transform: translateY(0);
    opacity: 0;
  }
  10% {
    opacity: 1;
  }
  100% {
    transform: translateY(-50vh);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .symbol {
    animation: none;
  }
}
</style>
