<script setup lang="ts">
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Search } from '@lucide/vue';
import { Skeleton } from '@/components/ui/skeleton';
import { commandMenuOpen } from '@/lib/command-menu';
import ThemeToggle from './ThemeToggle.vue';

/** The search shortcut as this platform writes it. */
const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

export interface Crumb {
  label: string;
  to?: string;
}

defineProps<{
  crumbs: Crumb[];
  title?: string;
  description?: string;
  large?: boolean;
  /** Shows a placeholder title while the page's data loads. */
  loading?: boolean;
}>();
</script>

<template>
  <header
    class="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 lg:px-6"
  >
    <SidebarTrigger class="-ml-1.5 text-muted-foreground" />
    <Separator orientation="vertical" class="mr-1.5 h-4! self-center!" />
    <Breadcrumb class="min-w-0">
      <BreadcrumbList class="flex-nowrap">
        <template v-for="(crumb, index) in crumbs" :key="index">
          <BreadcrumbSeparator v-if="index > 0" />
          <BreadcrumbItem class="min-w-0">
            <BreadcrumbLink v-if="crumb.to && index < crumbs.length - 1" as-child>
              <RouterLink :to="crumb.to" class="truncate">{{ crumb.label }}</RouterLink>
            </BreadcrumbLink>
            <BreadcrumbPage v-else class="truncate">{{ crumb.label }}</BreadcrumbPage>
          </BreadcrumbItem>
        </template>
      </BreadcrumbList>
    </Breadcrumb>
    <div class="ml-auto flex shrink-0 items-center gap-2">
      <slot name="toolbar" />
      <button
        type="button"
        class="flex h-8 items-center gap-2 rounded-md border bg-subtle px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:w-64"
        aria-label="Search experiments, agents and tasks"
        aria-keyshortcuts="Meta+K Control+K"
        @click="commandMenuOpen = true"
      >
        <Search class="size-4 shrink-0" aria-hidden="true" />
        <span class="hidden flex-1 text-left md:inline">Search…</span>
        <kbd
          class="hidden rounded border bg-background px-1.5 font-mono text-[11px] text-muted-foreground md:inline"
          >{{ shortcut }}</kbd
        >
      </button>
      <ThemeToggle />
    </div>
  </header>

  <div
    v-if="title || loading"
    class="mx-auto flex w-full max-w-[96rem] flex-wrap items-start justify-between gap-x-8 gap-y-4 px-4 pt-7 sm:px-6 xl:px-8"
    :class="large && 'lg:items-end lg:pt-10'"
  >
    <div class="min-w-0 grow basis-64 space-y-1.5">
      <Skeleton v-if="loading && !title" class="h-8 w-72 max-w-full" />
      <h1
        v-else
        class="break-words text-pretty leading-tight"
        :class="large ? 'text-3xl tracking-[-0.035em] sm:text-5xl' : 'text-2xl sm:text-3xl'"
      >
        {{ title }}
      </h1>
      <p v-if="description" class="max-w-[70ch] text-pretty text-muted-foreground">
        {{ description }}
      </p>
      <div
        v-if="$slots.meta"
        class="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-sm text-muted-foreground"
      >
        <slot name="meta" />
      </div>
    </div>
    <div v-if="$slots.actions" class="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
