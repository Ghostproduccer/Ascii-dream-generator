<script setup>
import { computed } from "vue";
import { useTicker } from "@/composables/useTicker";

// Every symbol is a single UTF-16 unit, so string indexing is safe.
const SYMBOLS = "▚▦▂┐▗▣▄▌┤▅▇└░┬▧▁┘▖▞│▢▤▓▝▨┴□▀┼■─▐├┌▃═▩▘";
const SYMBOL_COUNT = 80;
const FRAME_INTERVAL = 100;

const random = (min, max) => min + Math.random() * (max - min);

// Generated once, outside the template, so re-renders never reshuffle them.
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
  bottom: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: -1;
  overflow: hidden;
}

.symbol {
  position: absolute;
  font-family: monospace;
  line-height: 1.1;
  animation-name: float;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

@keyframes float {
  0% {
    transform: translateY(0) rotate(0deg);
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
</style>
