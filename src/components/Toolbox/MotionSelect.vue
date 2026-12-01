<script setup>
import DropdownMenu from "./DropdownMenu.vue";
import { MOTIONS } from "@/constants";

defineProps({
  placement: { type: String, default: "down" },
});

const motion = defineModel({ type: String, required: true });
</script>

<template>
  <div class="motion-select">
    <span class="label">Motion</span>
    <DropdownMenu v-model="motion" :options="MOTIONS" label="Motion" :placement="placement" />
  </div>
</template>

<style scoped>
.motion-select {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  font-family: sans-serif;
  font-size: 14px;
}

.label {
  font-weight: 500;
}
</style>
