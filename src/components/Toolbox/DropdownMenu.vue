<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
  options: { type: Array, required: true }, // [{ name, value }]
  modelValue: { type: String, default: undefined },
  placeholder: { type: String, default: "Select..." },
  label: { type: String, default: "" },
  // "up" opens the list above the trigger (for menus at the bottom of the screen).
  placement: {
    type: String,
    default: "down",
    validator: (v) => ["down", "up"].includes(v),
  },
});

// `select` allows using it as an action menu without v-model.
const emit = defineEmits(["update:modelValue", "select"]);

const root = ref(null);
const isOpen = ref(false);

const selectedName = computed(
  () => props.options.find((o) => o.value === props.modelValue)?.name ?? props.placeholder,
);
const visibleOptions = computed(() => props.options.filter((o) => o.value !== props.modelValue));
const ariaLabel = computed(() =>
  props.label ? `${props.label}: ${selectedName.value}` : undefined,
);

const close = () => (isOpen.value = false);

const selectOption = (option) => {
  emit("update:modelValue", option.value);
  emit("select", option.value);
  close();
};

const onDocumentClick = (event) => {
  if (!root.value?.contains(event.target)) close();
};

onMounted(() => document.addEventListener("click", onDocumentClick));
onBeforeUnmount(() => document.removeEventListener("click", onDocumentClick));
</script>

<template>
  <div ref="root" class="dropdown" @keydown.esc="close">
    <button
      type="button"
      class="dropdown-trigger"
      aria-haspopup="true"
      :aria-expanded="isOpen"
      :aria-label="ariaLabel"
      @click="isOpen = !isOpen"
    >
      {{ selectedName }}
    </button>
    <ul v-show="isOpen" class="dropdown-list" :class="`dropdown-list--${placement}`">
      <li v-for="option in visibleOptions" :key="option.value">
        <button type="button" class="dropdown-option" @click="selectOption(option)">
          {{ option.name }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.dropdown {
  border: 1px solid var(--color-muted);
  background: var(--color-background);
  position: relative;
  width: 100%;
}

.dropdown-trigger,
.dropdown-option {
  display: block;
  width: 100%;
  padding: 0.4em 0.6em;
  text-align: left;
  font: inherit;
  letter-spacing: inherit;
  background: none;
  cursor: pointer;
  user-select: none;
}

.dropdown-trigger {
  color: inherit;
}

.dropdown-list {
  list-style: none;
  margin: 0;
  padding: 0.3em 0;
  border: 1px solid var(--color-muted);
  background: var(--color-background);
  position: absolute;
  left: -1px;
  width: calc(100% + 2px);
  z-index: 10;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
}

.dropdown-list--up {
  bottom: 100%; /* from the padding box, so it sits on the trigger's top border */
}

.dropdown-option {
  color: var(--color-muted);
  border: 1px solid transparent;
}

.dropdown-option:focus-visible {
  color: var(--color-primary);
  border-color: var(--color-muted);
}

@media (hover: hover) {
  .dropdown-option:hover {
    color: var(--color-primary);
    border-color: var(--color-muted);
  }
}

@media (pointer: coarse) {
  .dropdown-trigger,
  .dropdown-option {
    min-height: var(--tap);
  }
}
</style>
