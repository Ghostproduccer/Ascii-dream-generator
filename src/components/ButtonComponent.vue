<script setup>
import { computed } from "vue";

// click, disabled and aria-* fall through to the native <button>.
const props = defineProps({
  variant: {
    type: String,
    default: "primary",
    validator: (v) => ["primary", "secondary"].includes(v),
  },
  size: {
    type: String,
    default: "md",
    validator: (v) => ["sm", "md", "lg"].includes(v),
  },
  type: { type: String, default: "button" },
});

const classes = computed(() => ["btn", `btn--${props.variant}`, `btn--${props.size}`]);
</script>

<template>
  <button :class="classes" :type="type">
    <slot>Button</slot>
  </button>
</template>

<style scoped>
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-weight: 600;
  border: 1px solid var(--color-muted);
  transition:
    background-color 0.12s ease,
    transform 0.06s ease;
  user-select: none;
}

.btn--primary {
  background: var(--color-muted);
  color: var(--color-background);
}
.btn--secondary {
  background: var(--color-background);
  color: var(--color-muted);
}

/* Hover only where it exists, so styles don't stick after a tap. */
@media (hover: hover) {
  .btn--primary:hover {
    background: var(--color-primary);
    border-color: currentColor;
  }
  .btn--secondary:hover {
    color: var(--color-primary);
    border-color: currentColor;
  }
}

@media (pointer: coarse) {
  .btn {
    min-height: var(--tap);
  }
}

.btn--sm {
  padding: 0.25rem 0.5rem;
  font-size: 0.85rem;
}
.btn--md {
  padding: 0.5rem 1rem;
  font-size: 1rem;
}
.btn--lg {
  padding: 0.75rem 1.25rem;
  font-size: 1.125rem;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}
</style>
