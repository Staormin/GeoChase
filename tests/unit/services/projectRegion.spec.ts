import type { ProjectLayerData } from '@/types/project';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseProjectJSON } from '@/domain/layers';
import { searchAssistantPlaces } from '@/services/assistant/geocoding';
import { getRecoverySources, saveUnassignedWork } from '@/services/projectRecovery';
import { exportProjectAsJSON, getAllProjects, importProjectFromJSON } from '@/services/storage';
import { useImageMapStore } from '@/stores/imageMap';
import { useProjectsStore } from '@/stores/projects';
import { useUIStore } from '@/stores/ui';

function empty(): ProjectLayerData {
  return { circles: [], lineSegments: [], points: [], polygons: [], notes: [] };
}

describe('project region', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the region through autosave, rename, view changes, switching, reload and export', () => {
    vi.useFakeTimers();
    const projects = useProjectsStore();
    projects.createAndSwitchProject('Abroad', 'mercator', undefined, 'world');
    const id = projects.activeProjectId;
    projects.autoSaveActiveProject(empty());
    projects.updateProject(0, 'Renamed', empty());
    projects.updateViewData({ topPanelOpen: false, sidePanelOpen: true });
    vi.advanceTimersByTime(300);
    expect(getAllProjects()[0]?.region).toBe('world');
    projects.createAndSwitchProject('Home');
    expect(projects.activeRegion).toBe('france');
    projects.setActiveProject(id);
    expect(projects.activeRegion).toBe('world');
    setActivePinia(createPinia());
    const reloaded = useProjectsStore();
    expect(reloaded.activeRegion).toBe('world');
    const json = exportProjectAsJSON(reloaded.activeProject!);
    expect(parseProjectJSON(json).region).toBe('world');
    expect(importProjectFromJSON(json)?.region).toBe('world');
  });

  it('changes the region of the open project without touching its drawings', () => {
    const projects = useProjectsStore();
    const data = {
      ...empty(),
      points: [{ id: 'p', name: 'P', coordinates: { lat: 1, lon: 2 } }],
    };
    projects.createAndSwitchProject('Hunt', 'geodesic', data);
    projects.setRegion('world');
    expect(projects.activeRegion).toBe('world');
    expect(getAllProjects()[0]).toMatchObject({ region: 'world', projection: 'geodesic', data });
    projects.setRegion('france');
    expect(getAllProjects()[0]?.region).toBe('france');
  });

  it('defaults earlier projects to France and rejects unknown regions', () => {
    localStorage.setItem(
      'geochase_projects',
      JSON.stringify([{ id: 'old', name: 'Old', data: empty() }])
    );
    localStorage.setItem('geochase_activeProjectId', 'old');
    expect(useProjectsStore().activeRegion).toBe('france');
    expect(parseProjectJSON(JSON.stringify(empty())).region).toBe('france');
    for (const region of ['europe', null, 1])
      expect(() => parseProjectJSON(JSON.stringify({ region, data: empty() }))).toThrow();
  });

  it('recovers unassigned work with its region', () => {
    saveUnassignedWork(empty(), 'mercator', 'world');
    expect(getRecoverySources()[0]).toMatchObject({ projection: 'mercator', region: 'world' });
  });

  it('opens worldwide projects on Google Maps and returns to IGN only from that choice', async () => {
    const projects = useProjectsStore();
    const ui = useUIStore();
    useImageMapStore();
    projects.createAndSwitchProject('Home');
    await Promise.resolve();
    expect(ui.mapProvider).toBe('geoportail');
    projects.createAndSwitchProject('Abroad', 'mercator', undefined, 'world');
    await Promise.resolve();
    expect(ui.mapProvider).toBe('google-plan');
    projects.createAndSwitchProject('Home again');
    await Promise.resolve();
    expect(ui.mapProvider).toBe('geoportail');
    ui.mapProvider = 'google-satellite';
    projects.setRegion('world');
    await Promise.resolve();
    expect(ui.mapProvider).toBe('google-satellite');
    ui.mapProvider = 'google-plan';
    projects.setRegion('france');
    await Promise.resolve();
    expect(ui.mapProvider).toBe('google-plan');
  });

  it('labels worldwide assistant places with their type and context', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          features: [
            {
              properties: {
                name: 'Fontainebleau',
                osm_value: 'town',
                county: 'Seine-et-Marne',
                country: 'France',
              },
              geometry: { coordinates: [2.7, 48.4] },
            },
          ],
        })
      )
    );
    expect(
      await searchAssistantPlaces('Fontainebleau', 'world', new AbortController().signal)
    ).toEqual([
      expect.objectContaining({
        main: 'Fontainebleau (town), Seine-et-Marne, France',
        coordinates: { lat: 48.4, lon: 2.7 },
      }),
    ]);
  });
});
