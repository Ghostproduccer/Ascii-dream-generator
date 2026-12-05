import { onBeforeUnmount, onMounted, ref } from "vue";

/** Reactive `matchMedia(query).matches`. */
export function useMediaQuery(query) {
  const matches = ref(typeof matchMedia !== "undefined" && matchMedia(query).matches);
  let mql = null;
  const sync = () => (matches.value = mql.matches);

  onMounted(() => {
    mql = matchMedia(query);
    sync();
    mql.addEventListener("change", sync);
  });
  onBeforeUnmount(() => mql?.removeEventListener("change", sync));

  return matches;
}
