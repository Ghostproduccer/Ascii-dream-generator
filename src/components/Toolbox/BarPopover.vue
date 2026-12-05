<script setup>
import { onBeforeUnmount, onMounted, ref, useId } from "vue";

defineProps({
  label: { type: String, required: true },
  // "start": the panel lines up with the trigger's left edge; "end": its right edge.
  align: { type: String, default: "start" },
  // The bar's main action: always outlined.
  primary: { type: Boolean, default: false },
});

// Controlled by the bar, so only one popover is open at a time.
const open = defineModel("open", { type: Boolean, default: false });

const root = ref(null);
const panelId = useId();

const onDocumentPointerDown = (event) => {
  if (open.value && !root.value?.contains(event.target)) open.value = false;
};

onMounted(() => document.addEventListener("pointerdown", onDocumentPointerDown));
onBeforeUnmount(() => document.removeEventListener("pointerdown", onDocumentPointerDown));
</script>

<template>
  <div ref="root" class="popover" @keydown.esc.stop="open = false">
    <button
      type="button"
      class="trigger"
      :class="{ active: open, primary }"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open = !open"
    >
      <slot name="trigger">{{ label }} <span class="caret" aria-hidden="true">▾</span></slot>
    </button>
    <Transition name="pop">
      <div v-show="open" :id="panelId" class="panel" :class="`panel--${align}`">
        <slot />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.popover {
  position: relative;
}

.trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.45em 0.9em;
  font: inherit;
  letter-spacing: inherit;
  color: var(--color-muted);
  background: none;
  border: 1px solid transparent;
  cursor: pointer;
  white-space: nowrap;
  transition:
    color 0.15s,
    border-color 0.15s;
}

.trigger:hover,
.trigger.active,
.trigger.primary,
.trigger:focus-visible {
  color: var(--color-primary);
  border-color: var(--color-muted);
}

.caret {
  font-size: 0.75em;
  transition: transform 0.2s;
}

.active .caret {
  transform: rotate(180deg);
}

.panel {
  position: absolute;
  top: calc(100% + 0.75rem);
  z-index: 20;
  width: 17rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.1rem;
  color: var(--color-primary);
  background: rgb(13 13 13 / 0.78);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid rgb(163 163 163 / 0.45);
  box-shadow: 0 12px 40px rgb(0 0 0 / 0.6);
}

.panel--start {
  left: 0;
}

.panel--end {
  right: 0;
}

.pop-enter-active,
.pop-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .pop-enter-from,
  .pop-leave-to {
    transform: none;
  }
}
</style>
