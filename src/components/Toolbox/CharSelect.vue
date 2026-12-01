<script setup>
import DropdownMenu from "./DropdownMenu.vue";
import { CHARSETS } from "@/constants";

defineProps({
  placement: { type: String, default: "down" },
});

const charSet = defineModel({ type: String, required: true });
</script>

<template>
  <div class="char-select">
    <span class="label">Select a CharSet</span>
    <DropdownMenu v-model="charSet" :options="CHARSETS" label="CharSet" :placement="placement" />
  </div>
</template>

<style scoped>
.char-select {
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
