<script setup lang="ts">
import { motion } from 'motion-v';
</script>

<template>
  <!-- SidebarInset is the page's <main>; this lays out its content and eases it in. -->
  <motion.div
    class="flex w-full flex-col gap-6 px-6 pt-6 pb-16 xl:px-8"
    :initial="{ opacity: 0, y: 6 }"
    :animate="{ opacity: 1, y: 0 }"
  >
    <slot />
  </motion.div>
</template>
