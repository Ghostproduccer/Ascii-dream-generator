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
</script>

<template>
  <div class="container">
    <label :for="id">{{ label }}</label>
    <input
      :id="id"
      v-model.number="displayValue"
      class="slider"
      type="range"
      :min="min"
      :max="max"
    />
    <div class="value">{{ displayValue }}</div>
  </div>
</template>

<style scoped>
.container {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.slider {
  width: 100%;
  height: 6px;
  accent-color: var(--color-muted);
  border-radius: 3px;
  cursor: pointer;
}
.value {
  text-align: right;
  font-size: 0.9rem;
  color: var(--color-primary);
}
</style>
