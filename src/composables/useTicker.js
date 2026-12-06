import { onBeforeUnmount, onMounted, ref, toValue, watch } from "vue";

// A counter that increments every `interval` ms; frozen under reduced motion.
export function useTicker(interval) {
  const tick = ref(0);
  let id = null;
  let reducedMotion = null;

  const stop = () => {
    clearInterval(id);
    id = null;
  };
  const start = () => {
    stop();
    if (reducedMotion?.matches) return;
    id = setInterval(() => tick.value++, toValue(interval));
  };

  onMounted(() => {
    reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion.addEventListener("change", start);
    start();
  });
  onBeforeUnmount(() => {
    reducedMotion?.removeEventListener("change", start);
    stop();
  });
  watch(() => toValue(interval), start);

  return tick;
}
