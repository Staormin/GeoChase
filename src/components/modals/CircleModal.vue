<template>
  <FloatingDialog
    v-model="isOpen"
    max-width="500px"
    @keydown.enter="submitForm"
    @keydown.esc="closeModal"
  >
    <v-card>
      <v-card-title>{{ isEditing ? $t('circle.editTitle') : $t('circle.title') }}</v-card-title>

      <v-card-text>
        <v-form @submit.prevent="submitForm">
          <v-text-field
            v-model="form.name"
            class="mb-4"
            density="compact"
            :label="$t('circle.name')"
            variant="outlined"
          />

          <!-- Center Point selector -->
          <v-select
            v-model="form.centerCoord"
            class="mb-4"
            clearable
            density="compact"
            item-title="label"
            item-value="value"
            :items="coordinateItems"
            :label="$t('common.center')"
            :placeholder="$t('line.selectPoint')"
            variant="outlined"
          >
            <template #no-data>
              <v-list-item>
                <v-list-item-title class="text-caption">{{
                  $t('sidebar.noPoints')
                }}</v-list-item-title>
              </v-list-item>
            </template>
          </v-select>

          <DistanceField
            v-model="form.radius"
            class="mb-4"
            density="compact"
            :label="$t('circle.radius')"
            min="0"
            step="0.1"
            type="number"
            variant="outlined"
          />
        </v-form>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn text @click="closeModal">{{ $t('common.cancel') }}</v-btn>

        <v-btn color="primary" @click="submitForm">{{
          isEditing ? $t('common.save') : $t('common.add')
        }}</v-btn>
      </v-card-actions>
    </v-card>
  </FloatingDialog>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import DistanceField from '@/components/shared/DistanceField.vue';
import FloatingDialog from '@/components/shared/FloatingDialog.vue';
import { useDrawingContext } from '@/composables/mapContext';
import { reverseGeocode } from '@/services/geocoding';
import { useLayersStore } from '@/stores/layers';
import { useProjectsStore } from '@/stores/projects';
import { useUIStore } from '@/stores/ui';

const uiStore = useUIStore();
const layersStore = useLayersStore();
const projectsStore = useProjectsStore();
const drawing = useDrawingContext();
const { t } = useI18n();

const form = ref({
  name: '',
  centerCoord: '',
  radius: 5,
});

const coordinateItems = computed(() => {
  return layersStore.sortedPoints.map((point) => ({
    label: `${point.name} (${point.coordinates.lat.toFixed(6)}, ${point.coordinates.lon.toFixed(6)})`,
    value: `${point.coordinates.lat}, ${point.coordinates.lon}`,
  }));
});

const isOpen = computed({
  get: () => uiStore.isModalOpen('circleModal'),
  set: (value) => {
    if (!value) {
      closeModal();
    }
  },
});

const isEditing = computed(() => {
  return uiStore.isEditing('circle', uiStore.editingElement?.id || '');
});

// Watch for modal opening - pre-fill form with current element data
watch(
  () => isOpen.value,
  (newValue) => {
    if (newValue && uiStore.editingElement?.type === 'circle') {
      const circle = layersStore.circles.find((c) => c.id === uiStore.editingElement?.id);
      if (circle) {
        form.value = {
          name: circle.name,
          centerCoord: `${circle.center.lat}, ${circle.center.lon}`,
          radius: circle.radius,
        };
      }
    }
  },
  { immediate: true }
);

// Watch for creating state changes with pre-fill values
watch(
  () => uiStore.creatingElement,
  (newValue) => {
    if (newValue?.type === 'circle') {
      // Reset form to defaults
      form.value = {
        name: '',
        centerCoord: '',
        radius: 5,
      };

      // Apply pre-fill values if they exist
      if (uiStore.circleCenterPreFill) {
        form.value.centerCoord = `${uiStore.circleCenterPreFill.lat}, ${uiStore.circleCenterPreFill.lon}`;
      }
    }
  },
  { immediate: true }
);

async function submitForm() {
  if (!form.value.centerCoord) {
    uiStore.addToast(t('circle.errors.invalidCenter'), 'error');
    return;
  }

  if (form.value.radius <= 0) {
    uiStore.addToast(t('circle.errors.invalidRadius'), 'error');
    return;
  }

  // Parse coordinates
  const parts = form.value.centerCoord.split(',').map((s) => Number.parseFloat(s.trim()));
  if (parts.length !== 2 || parts.some((p) => Number.isNaN(p))) {
    uiStore.addToast(t('validation.invalidCoordinates'), 'error');
    return;
  }

  const centerLat = parts[0]!;
  const centerLon = parts[1]!;

  // Autogenerate name if empty
  let name = form.value.name.trim();
  if (!name) {
    // Check if coordinates match a saved point
    const matchingPoint = layersStore.sortedPoints.find(
      (p) =>
        Math.abs(p.coordinates.lat - centerLat) < 0.0001 &&
        Math.abs(p.coordinates.lon - centerLon) < 0.0001
    );

    if (matchingPoint) {
      name = `${t('common.circle')} ${matchingPoint.name}`;
    } else {
      // Try reverse geocoding
      const { address } = await reverseGeocode(centerLat, centerLon, projectsStore.activeRegion);
      name = address
        ? `${t('common.circle')} ${address}`
        : `${t('common.circle')} ${layersStore.circleCount + 1}`;
    }
  }

  if (isEditing.value && uiStore.editingElement) {
    // Update existing circle
    drawing.updateCircle(uiStore.editingElement.id, centerLat, centerLon, form.value.radius, name);
    uiStore.addToast(t('circle.updated'), 'success');
    uiStore.stopEditing();
  } else {
    // Add new circle
    drawing.drawCircle(centerLat, centerLon, form.value.radius, name);
    uiStore.addToast(t('circle.created'), 'success');
  }
  closeModal();
  resetForm();
}

function closeModal() {
  uiStore.closeModal('circleModal');
  uiStore.stopEditing();
  uiStore.stopCreating();
}

function resetForm() {
  form.value = {
    name: '',
    centerCoord: '',
    radius: 5,
  };
}
</script>
