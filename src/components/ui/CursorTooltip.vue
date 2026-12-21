<template>
  <div
    v-if="tooltip.visible"
    class="cursor-tooltip"
    :style="{ left: tooltip.x + 'px', top: tooltip.y + 'px' }"
  >
    <div class="cursor-tooltip-content">
      <div class="cursor-tooltip-row">
        <span class="cursor-tooltip-label">{{ $t('common.distance') }}:</span>

        <span
          class="cursor-tooltip-value"
          :class="{ 'cursor-tooltip-typing': tooltip.typing?.field === 'distance' }"
          data-testid="cursor-tooltip-distance"
          >{{ typed('distance') ?? tooltip.distance }}</span
        >
      </div>

      <div class="cursor-tooltip-row">
        <span class="cursor-tooltip-label">{{ $t('common.azimuth') }}:</span>

        <span
          class="cursor-tooltip-value"
          :class="{ 'cursor-tooltip-typing': tooltip.typing?.field === 'azimuth' }"
          data-testid="cursor-tooltip-azimuth"
          >{{ typed('azimuth') ?? tooltip.azimuth }}</span
        >
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { CursorTooltipData } from '@/types/ui';

interface Props {
  tooltip: CursorTooltipData;
}

const props = defineProps<Props>();

/** The value being typed in this field, with a caret and its unit. */
function typed(field: 'azimuth' | 'distance') {
  const typing = props.tooltip.typing;
  if (typing?.field !== field) return null;
  if (field === 'azimuth') return `${typing.text}▏°`;
  return /[a-z]/i.test(typing.text) ? `${typing.text}▏` : `${typing.text}▏ km`;
}
</script>
<style scoped>
/* Cursor tooltip for free hand drawing */
.cursor-tooltip {
  position: fixed;
  z-index: 10000;
  pointer-events: none;
}

.cursor-tooltip-content {
  background: rgb(var(--v-theme-surface));
  border: 2px solid rgb(var(--v-theme-primary));
  border-radius: 6px;
  padding: 8px 12px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.4);
  font-size: 13px;
  min-width: 160px;
}

.cursor-tooltip-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 2px 0;
}

.cursor-tooltip-label {
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-weight: 500;
}

.cursor-tooltip-value {
  color: rgb(var(--v-theme-on-surface));
  font-weight: 600;
  font-family: monospace;
}

.cursor-tooltip-typing {
  color: rgb(var(--v-theme-primary));
  border-bottom: 1px solid rgb(var(--v-theme-primary));
}
</style>
