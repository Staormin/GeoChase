import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMapEventHandlers } from '@/composables/useMapEventHandlers';
import { useUIStore } from '@/stores/ui';

describe('useMapEventHandlers', () => {
  let pinia: any;
  let uiStore: any;
  let mockMapContainer: any;
  let mapEventHandlers: any;
  let mockRightClickHandler: any;
  let mockUnsubscribe: any;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    uiStore = useUIStore();

    // Create mock unsubscribe function
    mockUnsubscribe = vi.fn();

    // Create mock map container
    const viewport = document.createElement('div');
    mockMapContainer = {
      map: {
        value: {
          addInteraction: vi.fn(),
          removeInteraction: vi.fn(),
          getViewport: () => viewport,
          getTargetElement: () => viewport,
          on: vi.fn(),
          un: vi.fn(),
        },
      },
      onMapRightClick: vi.fn((handler) => {
        mockRightClickHandler = handler;
        return mockUnsubscribe;
      }),
    };

    // Initialize map event handlers
    mapEventHandlers = useMapEventHandlers(mockMapContainer);
  });

  describe('Setup', () => {
    it('should register right-click handler on setup', () => {
      mapEventHandlers.setup();

      expect(mockMapContainer.onMapRightClick).toHaveBeenCalled();
      expect(mockMapContainer.onMapRightClick).toHaveBeenCalledWith(expect.any(Function));
    });

    it('should return unsubscribe function', () => {
      const unsubscribe = mapEventHandlers.setup();

      expect(unsubscribe).toEqual(expect.any(Function));
      unsubscribe();
      expect(mockUnsubscribe).toHaveBeenCalledOnce();
    });
  });

  describe('Right-Click Handler', () => {
    beforeEach(() => {
      mapEventHandlers.setup();
    });

    it('should start creating point and open modal on right-click', () => {
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');
      const openModalSpy = vi.spyOn(uiStore, 'openModal');

      // Simulate right-click with coordinates
      mockRightClickHandler(48.856613, 2.352222);

      // Should start creating a point with prefill
      expect(startCreatingSpy).toHaveBeenCalledWith('point', {
        lat: 48.856613,
        lon: 2.352222,
      });

      expect(openModalSpy).toHaveBeenCalledWith('pointModal');
    });

    it('places the point exactly on the address search marker when right-clicked on it', () => {
      // A mock projection: one metre per pixel near the marker.
      mockMapContainer.map.value.getPixelFromCoordinate = ([x, y]: number[]) => [x, -y];
      uiStore.searchMarker = { lat: 48.853, lon: 2.3499, label: 'Notre-Dame de Paris' };
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');

      // Within a few pixels of the marker: its exact position and name.
      mockRightClickHandler(48.85305, 2.34992);
      expect(startCreatingSpy).toHaveBeenLastCalledWith(
        'point',
        { lat: 48.853, lon: 2.3499, name: 'Notre-Dame de Paris' },
        true
      );
      expect(uiStore.creatingElement).toMatchObject({ fromSearchMarker: true });

      // Elsewhere, the clicked position as usual.
      mockRightClickHandler(48.86, 2.36);
      expect(startCreatingSpy).toHaveBeenLastCalledWith('point', { lat: 48.86, lon: 2.36 });
      expect(uiStore.creatingElement).not.toHaveProperty('fromSearchMarker');
    });

    it('should not open point creation while drawing', () => {
      uiStore.startFreeHandDrawing(null, undefined, '');
      const openModalSpy = vi.spyOn(uiStore, 'openModal');
      mockRightClickHandler(48.856613, 2.352222);
      expect(openModalSpy).not.toHaveBeenCalled();
      expect(uiStore.freeHandDrawing.isDrawing).toBe(true);
    });

    it('should handle negative coordinates', () => {
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');

      // Test with negative coordinates
      mockRightClickHandler(-33.86882, 151.20929);

      expect(startCreatingSpy).toHaveBeenCalledWith('point', {
        lat: -33.86882,
        lon: 151.20929,
      });
    });

    it('should handle zero coordinates', () => {
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');

      // Test with zero coordinates (Null Island)
      mockRightClickHandler(0, 0);

      expect(startCreatingSpy).toHaveBeenCalledWith('point', {
        lat: 0,
        lon: 0,
      });
    });

    it('should handle very large coordinates', () => {
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');

      // Test with maximum valid latitude/longitude
      mockRightClickHandler(89.999999, 179.999999);

      expect(startCreatingSpy).toHaveBeenCalledWith('point', {
        lat: 89.999999,
        lon: 179.999999,
      });
    });

    it('should handle very small negative coordinates', () => {
      const startCreatingSpy = vi.spyOn(uiStore, 'startCreating');

      // Test with minimum valid latitude/longitude
      mockRightClickHandler(-89.999999, -179.999999);

      expect(startCreatingSpy).toHaveBeenCalledWith('point', {
        lat: -89.999999,
        lon: -179.999999,
      });
    });

    it('should always open point modal', () => {
      const openModalSpy = vi.spyOn(uiStore, 'openModal');

      // Multiple calls should always open pointModal
      mockRightClickHandler(10, 20);
      expect(openModalSpy).toHaveBeenLastCalledWith('pointModal');

      mockRightClickHandler(30, 40);
      expect(openModalSpy).toHaveBeenLastCalledWith('pointModal');
    });
  });

  describe('Cleanup', () => {
    it('should allow unsubscribing from events', () => {
      const unsubscribe = mapEventHandlers.setup();

      // Call unsubscribe
      unsubscribe();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });
});
