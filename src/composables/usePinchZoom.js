import { onBeforeUnmount, onMounted, ref } from "vue";

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP = 30; // px between the two taps
const TAP_SLOP = 8; // px a finger may move and still count as a tap

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Pinch / double-tap / ctrl+wheel zoom and drag-to-pan for the first child
 * of `viewport` (found lazily, since the canvas is created after mount).
 *
 * The offset is kept as a fraction of the viewport size, so the zoomed view
 * stays put when the viewport is resized (e.g. while the drawer moves).
 *
 * `onDoubleTap()`, if given, sees each double tap / double click first; when
 * it returns true it has handled it and the zoom stays as it is.
 */
export function usePinchZoom(viewport, { onDoubleTap } = {}) {
  const scale = ref(1);
  // Translation in viewport widths/heights; range [1 - scale, 0].
  let tx = 0;
  let ty = 0;

  const pointers = new Map();
  let pinch = null; // { distance, scale, anchorX, anchorY }
  let pan = null; // { x, y, tx, ty }
  let lastTap = null; // { time, x, y }
  let downAt = null; // { x, y } of the current single-finger press

  const target = () => viewport.value?.firstElementChild ?? null;
  const size = () => viewport.value.getBoundingClientRect();

  const apply = (animate) => {
    const el = target();
    if (!el) return;
    const s = scale.value;
    tx = clamp(tx, 1 - s, 0);
    ty = clamp(ty, 1 - s, 0);
    el.style.transformOrigin = "0 0";
    el.style.transition = animate ? "transform 0.3s cubic-bezier(0.2, 0.9, 0.1, 1)" : "none";
    el.style.transform = s === 1 ? "" : `translate(${tx * 100}%, ${ty * 100}%) scale(${s})`;
  };

  // Zooms to `next`, keeping the viewport point (px, py) (0..1 fractions) still.
  const zoomAt = (next, px, py, animate = false) => {
    const s = scale.value;
    const n = clamp(next, MIN_SCALE, MAX_SCALE);
    tx = px - (px - tx) * (n / s);
    ty = py - (py - ty) * (n / s);
    scale.value = n;
    apply(animate);
  };

  const reset = (animate = false) => {
    scale.value = 1;
    tx = ty = 0;
    apply(animate);
  };

  const fraction = (clientX, clientY) => {
    const r = size();
    return [(clientX - r.left) / r.width, (clientY - r.top) / r.height];
  };

  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y)];
  };

  const onPointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    try {
      // Keeps the gesture going if the finger slides off the canvas.
      viewport.value.setPointerCapture(event.pointerId);
    } catch {
      // Pointer already gone: the gesture still works inside the canvas.
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 2) {
      const [mx, my, distance] = midpoint();
      const [px, py] = fraction(mx, my);
      // The image point under the fingers, in unscaled viewport fractions.
      pinch = {
        distance,
        scale: scale.value,
        anchorX: (px - tx) / scale.value,
        anchorY: (py - ty) / scale.value,
      };
      pan = null;
      downAt = null;
    } else if (pointers.size === 1) {
      downAt = { x: event.clientX, y: event.clientY };
      pan = { x: event.clientX, y: event.clientY, tx, ty };
    }
  };

  const onPointerMove = (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pinch && pointers.size >= 2) {
      // Scale with the finger spread, and keep the image point that started
      // under the fingers under them: moving both fingers pans.
      const [mx, my, distance] = midpoint();
      const [px, py] = fraction(mx, my);
      const n = clamp(pinch.scale * (distance / pinch.distance), MIN_SCALE, MAX_SCALE);
      scale.value = n;
      tx = px - pinch.anchorX * n;
      ty = py - pinch.anchorY * n;
      apply(false);
    } else if (pan && scale.value > 1) {
      const r = size();
      tx = pan.tx + (event.clientX - pan.x) / r.width;
      ty = pan.ty + (event.clientY - pan.y) / r.height;
      apply(false);
    }
  };

  const onPointerUp = (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);

    if (pinch) {
      if (pointers.size < 2) pinch = null;
      // The finger left on screen continues as a pan from where it is now.
      if (pointers.size === 1) {
        const [p] = pointers.values();
        pan = { x: p.x, y: p.y, tx, ty };
      }
      if (pointers.size === 0 && scale.value < 1.05) reset(true);
      lastTap = null;
      return;
    }

    pan = null;
    const isTap =
      downAt && Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) < TAP_SLOP;
    downAt = null;
    if (!isTap) {
      lastTap = null;
      return;
    }

    const now = event.timeStamp;
    if (
      lastTap &&
      now - lastTap.time < DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP_SLOP
    ) {
      lastTap = null;
      if (onDoubleTap?.()) return;
      if (scale.value > 1) reset(true);
      else zoomAt(DOUBLE_TAP_SCALE, ...fraction(event.clientX, event.clientY), true);
    } else {
      lastTap = { time: now, x: event.clientX, y: event.clientY };
    }
  };

  // Trackpad pinch (and ctrl/⌘ + wheel). Plain wheel keeps scrolling the page.
  const onWheel = (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const [px, py] = fraction(event.clientX, event.clientY);
    zoomAt(scale.value * Math.exp(-event.deltaY * 0.01), px, py);
  };

  // Safari's own pinch gesture would otherwise zoom the whole page.
  const preventGesture = (event) => event.preventDefault();

  onMounted(() => {
    const el = viewport.value;
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", preventGesture);
  });

  onBeforeUnmount(() => {
    const el = viewport.value;
    if (!el) return;
    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointerup", onPointerUp);
    el.removeEventListener("pointercancel", onPointerUp);
    el.removeEventListener("wheel", onWheel);
    el.removeEventListener("gesturestart", preventGesture);
  });

  return { scale, reset };
}
