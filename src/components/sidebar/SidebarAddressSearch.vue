<template>
  <v-menu
    v-model="showResults"
    :close-on-content-click="false"
    location="bottom"
    max-height="400"
    :open-on-click="false"
  >
    <template #activator="{ props: menuProps }">
      <div v-bind="menuProps">
        <v-text-field
          v-model="addressSearchInput"
          :aria-label="$t('search.addressPlaceholder')"
          bg-color="surface-bright"
          class="my-0"
          clearable
          density="compact"
          hide-details
          :loading="addressSearchLoading"
          :placeholder="$t('search.addressPlaceholder')"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          @click="onInputClick"
          @keydown.enter.prevent="onEnter"
          @keydown.esc="showResults = false"
        />
      </div>
    </template>

    <v-card v-if="addressSearchResults.length > 0" elevation="24">
      <v-list class="pa-0" density="compact">
        <v-list-item
          v-for="(result, idx) in addressSearchResults"
          :key="idx"
          @click="onAddressSelect(result)"
        >
          <template #prepend>
            <v-icon icon="mdi-map-marker" size="small" />
          </template>

          <v-list-item-title class="text-sm font-weight-medium">
            {{ result.main }}
          </v-list-item-title>

          <v-list-item-subtitle class="text-xs">
            {{ result.secondary }}
          </v-list-item-subtitle>
        </v-list-item>
      </v-list>
    </v-card>

    <v-card v-else-if="searchUnavailable" elevation="24">
      <v-list-item class="text-sm" prepend-icon="mdi-keyboard-return">
        {{ $t('search.pressEnterToSearch') }}
      </v-list-item>
    </v-card>
  </v-menu>
</template>

<script lang="ts" setup>
import type { AddressSearchResult } from '@/services/geoportail';
import { Feature } from 'ol';
import { Point } from 'ol/geom';
import VectorLayer from 'ol/layer/Vector';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import { onUnmounted, ref, watch } from 'vue';
import { useMapContext } from '@/composables/mapContext';
import { searchPlaces, SearchUnavailableError } from '@/services/geocoding';
import { useProjectsStore } from '@/stores/projects';
import { useUIStore } from '@/stores/ui';

const uiStore = useUIStore();
const projectsStore = useProjectsStore();
const mapContainer = useMapContext();

const addressSearchResults = ref<AddressSearchResult[]>([]);
const addressSearchLoading = ref(false);
const addressSearchInput = ref<string>('');
const showResults = ref(false);
/** Photon is down: suggestions wait for Enter, which searches Nominatim instead. */
const searchUnavailable = ref(false);
let addressSearchTimeout: ReturnType<typeof setTimeout> | null = null;
let searchVersion = 0;
/** The chosen place's name, written into the field: showing it must not search again. */
let selectedLabel: string | null = null;

let searchMarkerLayer: VectorLayer<VectorSource> | null = null;
let searchMarkerSource: VectorSource | null = null;

function searchMarkerStyle(label: string) {
  return new Style({
    image: new CircleStyle({
      radius: 8,
      fill: new Fill({ color: '#ef4444' }),
      stroke: new Stroke({ color: '#1e293b', width: 2 }),
    }),
    text: new Text({
      text: label,
      font: '600 13px Roboto, sans-serif',
      offsetY: -20,
      fill: new Fill({ color: '#1e293b' }),
      stroke: new Stroke({ color: '#ffffff', width: 4 }),
    }),
  });
}

function showSearchMarker(lat: number, lon: number, label: string) {
  const olMap = mapContainer?.map?.value;
  if (!olMap) {
    return;
  }
  if (!searchMarkerSource) {
    searchMarkerSource = new VectorSource();
    searchMarkerLayer = new VectorLayer({
      source: searchMarkerSource,
      className: 'search-marker-layer',
      zIndex: 1000,
      updateWhileAnimating: true,
      updateWhileInteracting: true,
    });
    olMap.addLayer(searchMarkerLayer);
  }
  searchMarkerSource.clear();
  const feature = new Feature({ geometry: new Point(fromLonLat([lon, lat])) });
  feature.setStyle(searchMarkerStyle(label));
  searchMarkerSource.addFeature(feature);
  uiStore.searchMarker = { lat, lon, label };
}

/** Worldwide search ranks places near the map view first, e.g. among same-named streets. */
function mapCenter() {
  const center = mapContainer?.map?.value?.getView().getCenter();
  if (!center) return undefined;
  const [lon, lat] = toLonLat(center);
  return { lat: lat!, lon: lon! };
}

function clearSearchMarker() {
  const olMap = mapContainer?.map?.value;
  searchMarkerSource?.clear();
  if (searchMarkerLayer && olMap) {
    olMap.removeLayer(searchMarkerLayer);
  }
  searchMarkerLayer = null;
  searchMarkerSource = null;
  uiStore.searchMarker = null;
}

async function onAddressSearch(query: string) {
  const version = ++searchVersion;
  if (addressSearchTimeout) {
    clearTimeout(addressSearchTimeout);
  }

  addressSearchResults.value = [];
  showResults.value = false;
  searchUnavailable.value = false;
  // A new query, or an emptied field, replaces the place found before.
  clearSearchMarker();
  if (!query || !query.trim()) {
    addressSearchLoading.value = false;
    return;
  }

  addressSearchLoading.value = true;
  addressSearchTimeout = setTimeout(() => runSearch(query, version, true), 300);
}

async function runSearch(query: string, version: number, typing: boolean) {
  try {
    const results = await searchPlaces(query, projectsStore.activeRegion, {
      near: mapCenter(),
      typing,
    });
    if (version !== searchVersion) return;
    addressSearchResults.value = results;
    showResults.value = results.length > 0;
  } catch (error) {
    if (version !== searchVersion) return;
    if (error instanceof SearchUnavailableError) {
      searchUnavailable.value = true;
      showResults.value = true;
      return;
    }
    uiStore.addToast('Error searching addresses', 'error');
    showResults.value = false;
  } finally {
    if (version === searchVersion) addressSearchLoading.value = false;
  }
}

function onInputClick() {
  if (addressSearchResults.value.length > 0) {
    showResults.value = true;
  }
}

/** Shows the chosen place on the map until the next search, and closes the list. */
function onAddressSelect(result: AddressSearchResult) {
  const { lat, lon } = result.coordinates;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  showResults.value = false;
  selectedLabel = result.main;
  addressSearchInput.value = result.main;
  mapContainer.setCenter(lat, lon, Math.max(mapContainer.map.value?.getView().getZoom() ?? 0, 15));
  showSearchMarker(lat, lon, result.main);
}

function onEnter() {
  if (searchUnavailable.value && addressSearchInput.value?.trim()) {
    searchUnavailable.value = false;
    addressSearchLoading.value = true;
    void runSearch(addressSearchInput.value, ++searchVersion, false);
    return;
  }
  const first = addressSearchResults.value[0];
  if (first && (showResults.value || addressSearchInput.value !== selectedLabel)) {
    onAddressSelect(first);
  }
}

watch(addressSearchInput, (newVal) => {
  if (newVal === selectedLabel && newVal !== null) return;
  selectedLabel = null;
  onAddressSearch(newVal);
});

// The marker belongs to the project it was searched in.
watch(
  () => projectsStore.activeProjectId,
  () => {
    addressSearchInput.value = '';
    clearSearchMarker();
  }
);

// A point created on the marker (right-click) replaces it: the marker and the search go.
watch(
  () => uiStore.searchMarker,
  (marker) => {
    if (marker || !searchMarkerSource) return;
    clearSearchMarker();
    selectedLabel = null;
    addressSearchInput.value = '';
  }
);

onUnmounted(() => {
  searchVersion++;
  if (addressSearchTimeout) clearTimeout(addressSearchTimeout);
  clearSearchMarker();
});
</script>

<style scoped>
.geochase-title-header {
  position: relative;
  padding: 12px 0;
  margin-bottom: 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.geochase-title {
  font-size: 24px;
  font-weight: 500;
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  text-align: center;
  flex-grow: 1;
}
</style>
