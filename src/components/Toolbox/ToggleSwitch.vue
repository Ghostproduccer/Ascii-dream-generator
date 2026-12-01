<script setup>
defineProps({ label: { type: String, required: true } });
const model = defineModel({ type: Boolean, default: false });
</script>

<template>
  <label class="toggle">
    <span class="switch">
      <input v-model="model" type="checkbox" />
      <span class="slider"></span>
    </span>
    <span class="label-text">{{ label }}</span>
  </label>
</template>

<style scoped>
.toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

@media (pointer: coarse) {
  .toggle {
    min-height: var(--tap);
  }
}

@media (min-width: 900px) and (min-height: 600px) {
  .toggle {
    margin-top: 1rem;
  }
}

.label-text {
  font-size: 0.9rem;
  color: var(--color-primary);
}

.switch {
  position: relative;
  display: inline-block;
  width: 40px;
  height: 22px;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  inset: 0;
  background-color: var(--color-secondary);
  transition: 0.4s;
  border-radius: 22px;
}

.slider::before {
  position: absolute;
  content: "";
  height: 16px;
  width: 16px;
  left: 3px;
  bottom: 3px;
  background-color: var(--color-primary);
  transition: 0.4s;
  border-radius: 50%;
}

input:checked + .slider::before {
  transform: translateX(18px);
}

input:focus-visible + .slider {
  outline: 1px solid var(--color-primary);
  outline-offset: 2px;
}
</style>
