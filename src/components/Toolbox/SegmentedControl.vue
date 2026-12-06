<script setup>
import { useId } from "vue";

defineProps({
  options: { type: Array, required: true },
  label: { type: String, required: true },
  hideLabel: { type: Boolean, default: false },
});

const model = defineModel({ type: String, required: true });
const id = useId();

function onKeydown(event, options, index) {
  const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  let next = index;
  for (let step = 0; step < options.length; step++) {
    next = (next + keys[event.key] + options.length) % options.length;
    if (!options[next].disabled) break;
  }
  model.value = options[next].value;
  event.currentTarget.parentElement.children[next].focus();
}
</script>

<template>
  <div class="segmented">
    <span :id="id" class="label" :class="{ 'visually-hidden': hideLabel }">{{ label }}</span>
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
        :disabled="option.disabled"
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

.label {
  font-size: 0.75rem;
  line-height: 1.2;
  color: var(--color-muted);
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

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

.segment:disabled {
  opacity: 0.35;
  cursor: default;
}

.segment.on {
  color: var(--color-background);
  font-weight: bold;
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
