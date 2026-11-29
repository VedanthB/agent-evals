<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { Moon, Sun } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/lib/theme';

const theme = useTheme();
const dark = computed(() => theme.state.value === 'dark');
let revealing = false;

async function toggleTheme(event: MouseEvent) {
  if (revealing) return;
  const next = dark.value ? 'light' : 'dark';
  const button = event.currentTarget as HTMLButtonElement;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    theme.store.value = next;
    return;
  }

  const { left, top, width, height } = button.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  revealing = true;
  root.dataset.themeReveal = '';
  root.style.setProperty('--theme-reveal-x', `${x}px`);
  root.style.setProperty('--theme-reveal-y', `${y}px`);
  root.style.setProperty('--theme-reveal-radius', `${Math.ceil(radius)}px`);

  try {
    const transition = document.startViewTransition(async () => {
      theme.store.value = next;
      await nextTick();
    });
    await transition.finished;
  } catch {
    theme.store.value = next;
  } finally {
    delete root.dataset.themeReveal;
    root.style.removeProperty('--theme-reveal-x');
    root.style.removeProperty('--theme-reveal-y');
    root.style.removeProperty('--theme-reveal-radius');
    revealing = false;
  }
}
</script>

<template>
  <Button
    variant="ghost"
    size="icon"
    class="size-8"
    :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'"
    :title="dark ? 'Switch to light theme' : 'Switch to dark theme'"
    @click="toggleTheme"
  >
    <Sun v-if="dark" aria-hidden="true" />
    <Moon v-else aria-hidden="true" />
  </Button>
</template>
