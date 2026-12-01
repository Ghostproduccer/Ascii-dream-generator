<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
  options: { type: Array, required: true }, // [{ name, value }]
  modelValue: { type: String, default: undefined },
  placeholder: { type: String, default: "Select..." },
  label: { type: String, default: "" },
  // "up" opens the list above the trigger (for menus at the bottom of the screen).
  // It is anchored to the screen, so a scrolling parent (the drawer) can't clip it.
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
const upStyle = ref(null);

// Places the "up" list right above the trigger, as tall as the space above allows.
const placeUp = () => {
  const rect = root.value.getBoundingClientRect();
  upStyle.value = {
    position: "fixed",
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    bottom: `${innerHeight - rect.top}px`,
    maxHeight: `${Math.max(0, rect.top - 8)}px`,
  };
};

const close = () => {
  isOpen.value = false;
  removeFloatingListeners();
};

// While an "up" list is open, anything that moves the trigger closes it.
const onScroll = (event) => {
  if (!list.value?.contains(event.target)) close();
};
const addFloatingListeners = () => {
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", close);
};
function removeFloatingListeners() {
  document.removeEventListener("scroll", onScroll, true);
  window.removeEventListener("resize", close);
}

const list = ref(null);

const toggle = () => {
  if (isOpen.value) return close();
  if (props.placement === "up") {
    placeUp();
    addFloatingListeners();
  }
  isOpen.value = true;
};

const selectOption = (option) => {
  emit("update:modelValue", option.value);
  emit("select", option.value);
  close();
};

// pointerdown, not click: a drag on the drawer bar must close it too.
const onDocumentPointerDown = (event) => {
  if (isOpen.value && !root.value?.contains(event.target)) close();
};

onMounted(() => document.addEventListener("pointerdown", onDocumentPointerDown));
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  removeFloatingListeners();
});
</script>

<template>
  <div ref="root" class="dropdown" @keydown.esc="close">
    <button
      type="button"
      class="dropdown-trigger"
      aria-haspopup="true"
      :aria-expanded="isOpen"
      :aria-label="ariaLabel"
      @click="toggle"
    >
      {{ selectedName }}
    </button>
    <ul
      v-show="isOpen"
      ref="list"
      class="dropdown-list"
      :class="`dropdown-list--${placement}`"
      :style="placement === 'up' ? upStyle : null"
    >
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

/* Position comes from placeUp(); scrolls if the options don't fit above. */
.dropdown-list--up {
  left: 0;
  width: auto;
  overflow-y: auto;
  overscroll-behavior: contain;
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
