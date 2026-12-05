import { onBeforeUnmount, onMounted, ref, watch } from "vue";

const ACTIVITY_EVENTS = ["pointermove", "pointerdown", "keydown", "wheel"];

/**
 * `idle` turns true after `delay` ms without pointer / keyboard activity, and
 * back to false on the next one. Never idle while `keepVisible()` is true.
 */
export function useIdleHide({
  delay = 2500,
  keepVisible = () => false,
  enabled = () => true,
} = {}) {
  const idle = ref(false);
  let timer = null;

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (enabled() && !keepVisible()) idle.value = true;
    }, delay);
  };

  const onActivity = () => {
    idle.value = false;
    schedule();
  };

  // Whatever held it visible let go: start counting from now.
  watch(keepVisible, (keep) => {
    if (keep) {
      clearTimeout(timer);
      idle.value = false;
    } else schedule();
  });
  watch(enabled, (on) => {
    if (!on) idle.value = false;
    schedule();
  });

  onMounted(() => {
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    schedule();
  });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity));
  });

  return idle;
}
