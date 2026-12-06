<script setup>
defineProps({
  label: { type: String, required: true },
  latch: { type: Boolean, default: false },
});
const model = defineModel({ type: Boolean, default: false });
</script>

<template>
  <label class="toggle" :class="{ on: model, latch }">
    <input v-model="model" class="input" type="checkbox" :role="latch ? undefined : 'switch'" />
    <span class="label-text">{{ label }}</span>
    <span v-if="!latch" class="switch" aria-hidden="true"></span>
  </label>
</template>

<style scoped>
.toggle {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 2.4rem;
  padding: 0.4rem 0.7rem;
  background: var(--color-background);
  cursor: pointer;
  user-select: none;
}

@media (pointer: coarse) {
  .toggle {
    min-height: var(--tap);
  }
}

.input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  opacity: 0;
  pointer-events: none;
}

.label-text {
  font-size: 0.8rem;
  line-height: 1.2;
  color: var(--color-muted);
  transition: color 0.15s;
}

.on .label-text {
  color: var(--color-primary);
}

@media (hover: hover) {
  .toggle:hover .label-text {
    color: var(--color-primary);
  }
}

.switch {
  position: relative;
  flex: none;
  width: 26px;
  height: 14px;
  border: 1px solid var(--color-muted);
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.switch::before {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 8px;
  height: 8px;
  background: var(--color-muted);
  transition:
    transform 0.15s,
    background-color 0.15s;
}

.on .switch {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.on .switch::before {
  transform: translateX(12px);
  background: var(--color-background);
}

.latch {
  transition: background-color 0.15s;
}

.latch.on {
  background: var(--color-primary);
}

.latch.on .label-text {
  color: var(--color-background);
  font-weight: bold;
}

.latch:has(.input:focus-visible) {
  outline: 1px solid var(--color-primary);
  outline-offset: -3px;
}

.input:focus-visible ~ .switch {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .latch,
  .switch,
  .switch::before,
  .label-text {
    transition: none;
  }
}
</style>
