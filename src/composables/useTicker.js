import { onBeforeUnmount, onMounted, ref, toValue, watch } from "vue";

export function useTicker(interval) {
  const tick = ref(0);
  let id = null;

  const stop = () => {
    clearInterval(id);
    id = null;
  };
  const start = () => {
    stop();
    id = setInterval(() => tick.value++, toValue(interval));
  };

  onMounted(start);
  onBeforeUnmount(stop);
  watch(
    () => toValue(interval),
    () => {
      if (id !== null) start();
    },
  );

  return tick;
}
