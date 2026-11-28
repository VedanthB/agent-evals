<script setup lang="ts">
import { useRouter } from 'vue-router';
import { Copy, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useConfigs } from '@/lib/queries';

const router = useRouter();
const configs = useConfigs();

function open(event: MouseEvent, id: string) {
  if ((event.target as HTMLElement).closest('a, button') || event.metaKey || event.ctrlKey) return;
  void router.push(`/configs/${id}`);
}
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Configs' }]"
    title="Configs"
    description="An agent config fixes the model, reasoning, toolsets, skills, memory and turn limit. Experiments compare two of them."
  >
    <template #actions>
      <Button as-child>
        <RouterLink to="/configs/new"><Plus /> New config</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <TableSkeleton v-if="configs.isPending.value" :columns="6" />
    <ErrorState
      v-else-if="configs.isError.value"
      what="configs"
      :error="configs.error.value"
      @retry="configs.refetch()"
    />
    <div v-else-if="configs.data.value" class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Config</TableHead>
            <TableHead>Model</TableHead>
            <TableHead>Skills</TableHead>
            <TableHead>Memory</TableHead>
            <TableHead>Toolsets</TableHead>
            <TableHead class="text-right">Max turns</TableHead>
            <TableHead>Source</TableHead>
            <TableHead class="w-12"><span class="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="config in configs.data.value"
            :key="config.id"
            class="cursor-pointer"
            @click="open($event, config.id)"
          >
            <TableCell class="max-w-72">
              <RouterLink
                :to="`/configs/${config.id}`"
                class="block truncate font-medium hover:underline"
                >{{ config.name }}</RouterLink
              >
              <span class="font-mono text-xs text-muted-foreground">{{ config.id }}</span>
            </TableCell>
            <TableCell>
              <span class="font-mono text-[13px]">{{ config.definition.model.id }}</span>
              <span class="block text-xs text-muted-foreground">
                {{ config.definition.model.provider === 'mock' ? 'Offline mock' : 'OpenRouter' }}
                <template v-if="config.definition.model.reasoning.enabled">
                  · reasoning {{ config.definition.model.reasoning.effort ?? 'on' }}</template
                >
              </span>
            </TableCell>
            <TableCell class="font-mono text-[13px]">
              <span v-if="config.definition.skills.length">{{
                config.definition.skills.join(', ')
              }}</span>
              <span v-else class="font-sans text-muted-foreground">None</span>
            </TableCell>
            <TableCell :class="config.definition.memory === 'on' ? '' : 'text-muted-foreground'">
              {{ config.definition.memory === 'on' ? 'On' : 'Off' }}
            </TableCell>
            <TableCell class="max-w-56 truncate font-mono text-[13px] text-muted-foreground">{{
              config.definition.toolsets.join(', ')
            }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ config.definition.maxTurns }}</TableCell>
            <TableCell>
              <Badge variant="outline" class="font-normal text-muted-foreground">
                {{ config.source === 'file' ? 'File' : 'Created here' }}
              </Badge>
            </TableCell>
            <TableCell>
              <Tooltip>
                <TooltipTrigger as-child>
                  <Button variant="ghost" size="icon-sm" as-child>
                    <RouterLink
                      :to="`/configs/new?from=${config.id}`"
                      :aria-label="`Duplicate ${config.name}`"
                      ><Copy
                    /></RouterLink>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Duplicate</TooltipContent>
              </Tooltip>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  </PageBody>
</template>
