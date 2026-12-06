<script setup>
import { computed, useId } from "vue";

const props = defineProps({
  options: { type: Array, required: true }, // [{ name, value }]
  label: { type: String, required: true },
});

const model = defineModel({ type: String, required: true });
const id = useId();

const index = computed(() =>
  Math.max(
    0,
    props.options.findIndex((o) => o.value === model.value),
  ),
);
const current = computed(() => props.options[index.value]);
const pad = (n) => String(n).padStart(2, "0");
// The set's own glyphs, densest first, minus the trailing space.
// The first `accent` glyphs (written densest first) show in the accent colour.
const preview = computed(() =>
  Array.from(current.value.value.trimEnd())
    .slice(0, 12)
    .map((char, i) => ({ char, accent: i < (current.value.accent ?? 0) })),
);

const step = (delta) => {
  const n = props.options.length;
  model.value = props.options[(index.value + delta + n) % n].value;
};

function onKeydown(event) {
  const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (event.key in keys) step(keys[event.key]);
  else if (event.key === "Home") model.value = props.options[0].value;
  else if (event.key === "End") model.value = props.options.at(-1).value;
  else return;
  event.preventDefault();
}
</script>

<template>
  <div class="stepper" role="group" :aria-labelledby="`${id}-name`">
    <div
      class="lcd"
      tabindex="0"
      role="spinbutton"
      :aria-label="label"
      :aria-valuemin="1"
      :aria-valuemax="options.length"
      :aria-valuenow="index + 1"
      :aria-valuetext="current.name"
      @keydown="onKeydown"
    >
      <div class="lcd-top">
        <span class="num">{{ pad(index + 1) }}/{{ pad(options.length) }}</span>
        <span :id="`${id}-name`" class="name">{{ current.name }}</span>
      </div>
      <div class="glyphs" aria-hidden="true">
        <span v-for="(g, i) in preview" :key="i" :class="{ accent: g.accent }">{{ g.char }}</span>
      </div>
    </div>
    <div class="buttons">
      <button type="button" class="rack-btn" :aria-label="`Previous ${label}`" @click="step(-1)">
        ◀
      </button>
      <button type="button" class="rack-btn" :aria-label="`Next ${label}`" @click="step(1)">
        ▶
      </button>
    </div>
  </div>
</template>

<style scoped>
.stepper {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.lcd {
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--color-muted);
  cursor: default;
  outline: none;
  overflow: hidden;
}

.lcd:focus-visible {
  border-color: var(--color-primary);
}

.lcd-top {
  display: flex;
  gap: 0.6rem;
  align-items: baseline;
  font-size: 0.85rem;
  white-space: nowrap;
}

.num {
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
}

.name {
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-primary);
}

.glyphs {
  margin-top: 0.25rem;
  font-size: 1.15rem;
  letter-spacing: 0.2em;
  /* Fixed: fallback fonts (CJK, blocks) would change the line height. */
  height: 1.3em;
  line-height: 1.3em;
  white-space: nowrap;
  overflow: hidden;
  color: var(--color-primary);
}

.glyphs .accent {
  color: var(--color-accent);
}

.buttons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
</style>
