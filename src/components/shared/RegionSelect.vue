<template>
  <v-select
    v-model="region"
    data-testid="project-region-select"
    density="compact"
    :hint="$t(region === 'world' ? 'project.region.worldHint' : 'project.region.franceHint')"
    :items="options"
    :label="$t('project.region.label')"
    persistent-hint
    variant="outlined"
  />
</template>

<script setup lang="ts">
import type { ProjectRegion } from '@/types/project';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const region = defineModel<ProjectRegion>({ required: true });
const { t } = useI18n();
const options = computed(() => [
  { title: t('project.region.france'), value: 'france' },
  { title: t('project.region.world'), value: 'world' },
]);
</script>
