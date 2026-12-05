<script setup>
// A hardware-style push button with an LED. Toggle (aria-pressed) by default;
// `radio` makes it one option of a role="radiogroup".
const props = defineProps({
  label: { type: String, required: true },
  on: { type: Boolean, default: false },
  radio: { type: Boolean, default: false },
});

defineEmits(["press"]);
</script>

<template>
  <button
    type="button"
    class="rack-btn led-button"
    :class="{ on }"
    :role="props.radio ? 'radio' : undefined"
    :aria-checked="props.radio ? on : undefined"
    :aria-pressed="props.radio ? undefined : on"
    :tabindex="props.radio && !on ? -1 : undefined"
    @click="$emit('press')"
  >
    <span class="led" aria-hidden="true"></span>
    <span class="text">{{ label }}</span>
  </button>
</template>

<style scoped>
.led-button {
  justify-content: flex-start;
  gap: 0.55rem;
}

.led {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border: 1px solid var(--color-muted);
}

.on .led {
  background: currentColor;
  border-color: currentColor;
}

.on {
  border-color: var(--color-primary);
}
</style>
