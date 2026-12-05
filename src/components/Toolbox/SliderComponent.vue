<script setup>
import { computed, useId } from "vue";

const props = defineProps({
  label: { type: String, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  // Moving right lowers the stored value (smaller characters = more definition).
  inverted: { type: Boolean, default: false },
});

const model = defineModel({ type: Number, required: true });
const id = useId();

const mirror = (value) => props.max + props.min - value;

const displayValue = computed({
  get: () => (props.inverted ? mirror(model.value) : model.value),
  set: (value) => (model.value = props.inverted ? mirror(value) : value),
});

// How much of the track is lit, left of the thumb.
const fill = computed(() => ((displayValue.value - props.min) / (props.max - props.min)) * 100);
</script>

<template>
  <div class="fader">
    <div class="head">
      <label :for="id">{{ label }}</label>
      <output :for="id" class="value">{{ displayValue }}</output>
    </div>
    <input
      :id="id"
      v-model.number="displayValue"
      class="range"
      type="range"
      :min="min"
      :max="max"
      :style="{ '--fill': `${fill}%` }"
    />
  </div>
</template>

<style scoped>
/* Label and value on one line, a thin lit track below. */
.fader {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 0.75rem;
  line-height: 1.2;
}

label {
  color: var(--color-muted);
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.value {
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}

.range {
  -webkit-appearance: none;
  appearance: none;
  display: block;
  width: 100%;
  height: 1.25rem;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.range:focus-visible {
  outline: none;
}

/* WebKit / Blink */
.range::-webkit-slider-runnable-track {
  height: 2px;
  background: linear-gradient(
    to right,
    var(--color-primary) var(--fill),
    var(--color-secondary) var(--fill)
  );
}

.range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 8px;
  height: 14px;
  margin-top: -6px;
  background: var(--color-primary);
  border: none;
  border-radius: 0;
}

.range:focus-visible::-webkit-slider-thumb {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}

/* Firefox */
.range::-moz-range-track {
  height: 2px;
  background: var(--color-secondary);
}

.range::-moz-range-progress {
  height: 2px;
  background: var(--color-primary);
}

.range::-moz-range-thumb {
  width: 8px;
  height: 14px;
  background: var(--color-primary);
  border: none;
  border-radius: 0;
}

.range:focus-visible::-moz-range-thumb {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}

/* Fingers: a taller hit area and a bigger thumb; the track stays thin. */
@media (pointer: coarse) {
  .range {
    height: 2.5rem;
  }

  .range::-webkit-slider-thumb {
    width: 12px;
    height: 20px;
    margin-top: -9px;
  }

  .range::-moz-range-thumb {
    width: 12px;
    height: 20px;
  }
}
</style>
