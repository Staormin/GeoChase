<template>
  <!-- Shared top bar for workspace controls and tool instructions -->
  <TopBar @resize="topBarHeight = $event" />

  <MapEffects />
  <MapImages />
  <AssistantPanel />

  <!-- Fullscreen map -->
  <div
    id="map"
    :class="{
      'freehand-drawing': uiStore.freeHandDrawing.isDrawing,
      'map-background-hidden': !uiStore.mapBackgroundVisible,
    }"
  />

  <MapElementContextMenu
    v-if="contextMenu"
    :key="`${contextMenu.elementType}:${contextMenu.elementId}`"
    :selection="contextMenu"
  />

  <!-- Sidebar -->
  <v-navigation-drawer
    v-model="sidebarOpen"
    :class="{ 'sidebar-resizing': sidebarResize !== null }"
    data-testid="layers-sidebar"
    location="left"
    :permanent="screenWidth >= 960"
    :style="panelStyle"
    :width="sidebarWidth"
  >
    <div
      :aria-label="$t('sidebar.resize')"
      aria-orientation="vertical"
      :aria-valuemax="Math.round(sidebarMaxWidth)"
      :aria-valuemin="Math.round(sidebarMinWidth)"
      :aria-valuenow="Math.round(sidebarWidth)"
      class="sidebar-resize-handle"
      data-testid="sidebar-resize-handle"
      role="separator"
      tabindex="0"
      @keydown.end.prevent="setSidebarWidth(sidebarMaxWidth)"
      @keydown.home.prevent="setSidebarWidth(sidebarMinWidth)"
      @keydown.left.prevent="setSidebarWidth(sidebarWidth - 20)"
      @keydown.right.prevent="setSidebarWidth(sidebarWidth + 20)"
      @lostpointercapture="endSidebarResize"
      @pointercancel="endSidebarResize"
      @pointerdown.stop.prevent="startSidebarResize"
      @pointermove="moveSidebarResize"
      @pointerup="endSidebarResize"
    />
    <!-- Search Along Panel (when active) -->
    <SearchAlongPanelInline v-if="uiStore.searchAlongPanel.isOpen" />

    <!-- Normal sidebar content (when not in search mode) -->
    <SidebarLayersPanel v-else />
  </v-navigation-drawer>

  <!-- Sidebar toggle button -->
  <SidebarToggleButton v-model="sidebarOpen" :sidebar-width="sidebarWidth" />

  <!-- PDF Panel (right side) -->
  <v-navigation-drawer
    v-if="projectsStore.hasPdf()"
    v-model="uiStore.pdfPanelOpen"
    data-testid="pdf-panel"
    location="right"
    :style="panelStyle"
    :width="pdfPanelDisplayWidth"
  >
    <!-- Resize handle -->
    <div class="pdf-panel-resize-handle" @mousedown="startPdfPanelResize" />
    <!-- PDF Viewer -->
    <PdfViewer
      v-if="projectsStore.getPdfData()?.data"
      :pdf-data="projectsStore.getPdfData()?.data ?? ''"
      :pdf-name="projectsStore.getPdfData()?.name"
      :pdf-password="projectsStore.getPdfData()?.password"
      @delete="handleDeletePdf"
      @password-entered="handlePdfPasswordEntered"
    />
  </v-navigation-drawer>

  <!-- Modals -->
  <ModalsContainer />

  <!-- Toast notifications -->
  <ToastNotifications />

  <!-- Free hand drawing cursor tooltip -->
  <CursorTooltip :tooltip="cursorTooltip" />
  <IntersectionLineEditStatus />

  <!-- Precision mode indicator -->
  <PrecisionModeIndicator :precision-lens="precisionLens" />

  <!-- Tools -->
  <MapControls />
  <ToolsToolbar />
  <ToolsButton />
</template>

<script lang="ts" setup>
import type { useNoteTooltips } from '@/composables/useNoteTooltips';
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useDisplay } from 'vuetify';
import AssistantPanel from '@/components/assistant/AssistantPanel.vue';
import MapImages from '@/components/layers/MapImages.vue';
import MapControls from '@/components/layout/MapControls.vue';
import ToolsButton from '@/components/layout/ToolsButton.vue';
import ToolsToolbar from '@/components/layout/ToolsToolbar.vue';
import TopBar from '@/components/layout/TopBar.vue';
import SidebarLayersPanel from '@/components/sidebar/SidebarLayersPanel.vue';
import CursorTooltip from '@/components/ui/CursorTooltip.vue';
import IntersectionLineEditStatus from '@/components/ui/IntersectionLineEditStatus.vue';
import MapEffects from '@/components/ui/MapEffects.vue';
import ModalsContainer from '@/components/ui/ModalsContainer.vue';
import PrecisionModeIndicator from '@/components/ui/PrecisionModeIndicator.vue';
import SidebarToggleButton from '@/components/ui/SidebarToggleButton.vue';
import ToastNotifications from '@/components/ui/ToastNotifications.vue';
import { drawingKey, mapKey, noteTooltipsKey } from '@/composables/mapContext';
import { useAppSetup } from '@/composables/useAppSetup';
import { useAutoSave } from '@/composables/useAutoSave';
import { useDrawing } from '@/composables/useDrawing';
import { useVisibilityShortcuts } from '@/composables/useElementVisibility';
import { useHistory } from '@/composables/useHistory';
import { useMap } from '@/composables/useMap';
import { usePrecisionLens } from '@/composables/usePrecisionLens';
import { useViewDataSync } from '@/composables/useViewDataSync';
import { useAssistantStore } from '@/stores/assistant';
import { useProjectsStore } from '@/stores/projects';
import { useUIStore } from '@/stores/ui';

// Loaded when first shown: they bring pdf.js and the buffer geometry, unused at startup.
const PdfViewer = defineAsyncComponent(() => import('@/components/ui/PdfViewer.vue'));
const SearchAlongPanelInline = defineAsyncComponent(
  () => import('@/components/search/SearchAlongPanel.vue')
);

const { t } = useI18n();
const uiStore = useUIStore();
const projectsStore = useProjectsStore();
const assistant = useAssistantStore();
const { width: screenWidth } = useDisplay();
const topBarHeight = ref(64);
// Keep room for the panel toggle and its margins on narrow screens.
const availablePanelWidth = computed(() => Math.max(0, screenWidth.value - 56));
const savedSidebarWidth = Number(localStorage.getItem('geochase_sidebarWidth'));
const preferredSidebarWidth = ref(
  Number.isFinite(savedSidebarWidth) && savedSidebarWidth >= 280 ? savedSidebarWidth : 360
);
const sidebarMaxWidth = computed(() => Math.min(900, availablePanelWidth.value));
const sidebarMinWidth = computed(() => Math.min(280, sidebarMaxWidth.value));
const sidebarWidth = computed(() => Math.min(preferredSidebarWidth.value, sidebarMaxWidth.value));
const sidebarResize = ref<{ pointerId: number; startX: number; startWidth: number } | null>(null);

function setSidebarWidth(width: number) {
  preferredSidebarWidth.value = Math.max(
    sidebarMinWidth.value,
    Math.min(sidebarMaxWidth.value, width)
  );
  localStorage.setItem('geochase_sidebarWidth', String(preferredSidebarWidth.value));
}

function startSidebarResize(event: PointerEvent) {
  if (event.button !== 0 || sidebarResize.value) return;
  sidebarResize.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: sidebarWidth.value,
  };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function moveSidebarResize(event: PointerEvent) {
  const resize = sidebarResize.value;
  if (!resize || event.pointerId !== resize.pointerId) return;
  preferredSidebarWidth.value = Math.max(
    sidebarMinWidth.value,
    Math.min(sidebarMaxWidth.value, resize.startWidth + event.clientX - resize.startX)
  );
}

function endSidebarResize(event: PointerEvent) {
  if (sidebarResize.value?.pointerId !== event.pointerId) return;
  sidebarResize.value = null;
  localStorage.setItem('geochase_sidebarWidth', String(preferredSidebarWidth.value));
  const handle = event.currentTarget as HTMLElement;
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
}
const panelStyle = computed(() => {
  const top = uiStore.topBarOpen || uiStore.toolInstructionsVisible ? topBarHeight.value : 0;
  return { top: `${top}px`, height: `calc(100dvh - ${top}px)` };
});

async function handleDeletePdf() {
  await projectsStore.updatePdf(null, null);
  uiStore.setPdfPanelOpen(false);
  uiStore.addToast(t('pdf.deleted'), 'success');
}

async function handlePdfPasswordEntered(password: string) {
  // Save the password so it persists on reload
  await projectsStore.updatePdfPassword(password);
}

// PDF panel resize handling
const pdfPanelResizeWidth = ref(uiStore.pdfPanelWidth);
const isResizingPdfPanel = ref(false);

function startPdfPanelResize(e: MouseEvent) {
  e.preventDefault();
  const startX = e.clientX;
  const startWidth = pdfPanelDisplayWidth.value;
  isResizingPdfPanel.value = true;
  pdfPanelResizeWidth.value = startWidth;

  const onMouseMove = (moveEvent: MouseEvent) => {
    // Calculate new width (dragging left increases width for right panel)
    const deltaX = startX - moveEvent.clientX;
    const newWidth = Math.min(
      availablePanelWidth.value,
      Math.max(300, Math.min(900, startWidth + deltaX))
    );
    pdfPanelResizeWidth.value = newWidth;
  };

  const onMouseUp = () => {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    // Only update store on mouseup to trigger save
    uiStore.setPdfPanelWidth(pdfPanelResizeWidth.value);
    isResizingPdfPanel.value = false;
  };

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
  document.body.style.cursor = 'ew-resize';
  document.body.style.userSelect = 'none';
}

// Computed width that uses local value during resize, store value otherwise
const pdfPanelDisplayWidth = computed(() =>
  Math.min(
    availablePanelWidth.value,
    isResizingPdfPanel.value ? pdfPanelResizeWidth.value : uiStore.pdfPanelWidth
  )
);

const rightPanelWidth = computed(() => (assistant.open && screenWidth.value >= 960 ? 440 : 0));
const mapContainer = useMap('map', uiStore, { sidebarWidth, topBarHeight, rightPanelWidth });
const drawing = useDrawing(mapContainer);
useVisibilityShortcuts(drawing);
const precisionLens = usePrecisionLens(mapContainer);
const viewDataSync = useViewDataSync(mapContainer);

// Create a ref for note tooltips (will be initialized after map is ready)
const noteTooltipsRef = shallowRef<ReturnType<typeof useNoteTooltips> | null>(null);
const history = useHistory(drawing, noteTooltipsRef);

// Provide the map container, drawing functions, and note tooltips to all child components
provide(mapKey, mapContainer);
provide(drawingKey, drawing);
provide(noteTooltipsKey, noteTooltipsRef);

const sidebarOpen = ref(screenWidth.value >= 960);
uiStore.sidebarOpen = sidebarOpen.value;
const topBarOpen = ref(true);

// Sync local sidebarOpen with uiStore
watch(
  () => uiStore.sidebarOpen,
  (newValue) => {
    sidebarOpen.value = newValue;
  }
);

// Sync local topBarOpen with uiStore
watch(
  () => uiStore.topBarOpen,
  (newValue) => {
    topBarOpen.value = newValue;
  }
);

// Watch local sidebarOpen and refit map when it changes
watch(sidebarOpen, async (newValue, oldValue) => {
  // Sync to uiStore
  uiStore.sidebarOpen = newValue;

  // Refit map when sidebar opens/closes (after DOM updates)
  if (oldValue !== undefined && mapContainer.isMapInitialized.value) {
    // Wait for Vue to update the DOM
    await nextTick();

    // Force map to update its size calculation
    if (mapContainer.map.value) {
      mapContainer.map.value.updateSize();
    }

    // Refit immediately for snappy response
    mapContainer.refitMap(oldValue, newValue, undefined, undefined);
  }
});

// Watch local topBarOpen and refit map when it changes
watch(topBarOpen, async (newValue, oldValue) => {
  // Sync to uiStore
  uiStore.topBarOpen = newValue;

  // Refit map when top bar opens/closes (after DOM updates)
  if (oldValue !== undefined && mapContainer.isMapInitialized.value) {
    // Wait for Vue to update the DOM
    await nextTick();

    // Force map to update its size calculation
    if (mapContainer.map.value) {
      mapContainer.map.value.updateSize();
    }

    // Refit immediately for snappy response
    mapContainer.refitMap(undefined, undefined, oldValue, newValue);
  }
});

// Free hand drawing cursor tooltip
const cursorTooltip = ref<{
  visible: boolean;
  x: number;
  y: number;
  distance: string;
  azimuth: string;
}>({
  visible: false,
  x: 0,
  y: 0,
  distance: '',
  azimuth: '',
});

// Auto-save logic
useAutoSave();

const { initialize: initializeApp, contextMenu } = useAppSetup(
  mapContainer,
  drawing,
  noteTooltipsRef,
  cursorTooltip
);
let disposeApp: (() => void) | undefined;
let disposeViewSync: (() => void) | undefined;
let unmounted = false;

onMounted(async () => {
  disposeApp = await initializeApp();
  if (unmounted) {
    disposeApp();
    return;
  }
  await history.start();
  if (unmounted) return;
  disposeViewSync = viewDataSync.setupWatchers();
});

onBeforeUnmount(() => {
  unmounted = true;
  disposeViewSync?.();
  disposeApp?.();
});
</script>

<style scoped>
/* Use Vuetify theme colors via RGB */

/* Global styles for keyboard hints */
:global(.kbd-hint) {
  display: inline-block;
  padding: 2px 6px;
  margin-left: 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.4);
  color: rgba(255, 255, 255, 0.95);
  font-family: monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
}

/* Fix tooltip text color */
:global(.v-tooltip > .v-overlay__content) {
  color: rgba(255, 255, 255, 0.95) !important;
}

html,
body,
:global(#app) {
  height: 100%;
  margin: 0;
  padding: 0;
  background: rgb(var(--v-theme-background));
  overflow: hidden;
}

#map {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100dvh;
  z-index: 0;
}

:global(.ol-viewport) {
  background: rgb(var(--v-theme-background));
}

#map.map-background-hidden :deep(.ol-viewport) {
  background: #fff;
}

/* Cursor change for free hand drawing */
#map.freehand-drawing {
  cursor: crosshair !important;
}

#map.freehand-drawing * {
  cursor: crosshair !important;
}

.sidebar-resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  width: 8px;
  height: 100%;
  cursor: ew-resize;
  touch-action: none;
  z-index: 10;
}

.sidebar-resize-handle:hover,
.sidebar-resize-handle:focus-visible,
.sidebar-resizing .sidebar-resize-handle {
  background: rgba(var(--v-theme-primary), 0.3);
}

.sidebar-resizing {
  transition: none !important;
  user-select: none;
}

/* PDF panel resize handle */
.pdf-panel-resize-handle {
  position: absolute;
  left: 0;
  top: 0;
  width: 6px;
  height: 100%;
  cursor: ew-resize;
  z-index: 10;
  background: transparent;
  transition: background-color 0.15s ease;
}

.pdf-panel-resize-handle:hover {
  background: rgba(var(--v-theme-primary), 0.3);
}
</style>
