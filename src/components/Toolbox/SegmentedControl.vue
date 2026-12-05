<script setup>
import { useId } from "vue";

defineProps({
  options: { type: Array, required: true }, // [{ name, value }]
  label: { type: String, required: true },
});

const model = defineModel({ type: String, required: true });
const id = useId();

// Radio-group keys: arrows move the choice (and the focus) along the row.
function onKeydown(event, options, index) {
  const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  const next = (index + keys[event.key] + options.length) % options.length;
  model.value = options[next].value;
  event.currentTarget.parentElement.children[next].focus();
}
</script>

<template>
  <div class="segmented">
    <span :id="id" class="label">{{ label }}</span>
    <div class="row" role="radiogroup" :aria-labelledby="id">
      <button
        v-for="(option, i) in options"
        :key="option.value"
        type="button"
        role="radio"
        class="segment"
        :class="{ on: option.value === model }"
        :aria-checked="option.value === model"
        :tabindex="option.value === model ? 0 : -1"
        @click="model = option.value"
        @keydown="onKeydown($event, options, i)"
      >
        {{ option.name }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.segmented {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

/* Same as the faders' labels. */
.label {
  font-size: 0.75rem;
  line-height: 1.2;
  color: var(--color-muted);
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

/* One box, 1px dividers drawn by the gaps, like the toggle box. */
.row {
  display: grid;
  grid-auto-columns: 1fr;
  grid-auto-flow: column;
  gap: 1px;
  background: var(--color-secondary);
  border: 1px solid var(--color-secondary);
}

.segment {
  min-width: 0;
  min-height: 2.2rem;
  padding: 0.3rem 0.1rem;
  font: inherit;
  font-size: 0.75rem;
  letter-spacing: 0.05em;
  white-space: nowrap;
  color: var(--color-muted);
  background: var(--color-background);
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s;
}

@media (pointer: coarse) {
  .segment {
    min-height: var(--tap);
  }
}

@media (hover: hover) {
  .segment:not(.on):hover {
    color: var(--color-primary);
  }
}

/* The chosen one inverts, like a lit button. */
.segment.on {
  color: var(--color-background);
  background: var(--color-primary);
}

.segment:focus-visible {
  outline: 1px solid var(--color-primary);
  outline-offset: -3px;
}

.segment.on:focus-visible {
  outline-color: var(--color-background);
}

@media (prefers-reduced-motion: reduce) {
  .segment {
    transition: none;
  }
}
</style>
