<script setup lang="ts">
// The wave matrix mark: a 4×4 grid of dots whose sizes ripple diagonally (design/Logo-Wave.dc.html)
const R = [
  [3, 5, 7.5, 9.5],
  [5, 7.5, 9.5, 7.5],
  [7.5, 9.5, 7.5, 5],
  [9.5, 7.5, 5, 3],
]
const dots = R.flatMap((row, y) => row.map((r, x) => ({ cx: 17 + x * 22, cy: 17 + y * 22, r })))
withDefaults(defineProps<{ size?: number }>(), { size: 34 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 100 100" role="img" aria-label="PQMK">
    <circle
      v-for="(dot, i) in dots"
      :key="i"
      :cx="dot.cx"
      :cy="dot.cy"
      :r="dot.r"
      fill="currentColor"
    />
  </svg>
</template>
