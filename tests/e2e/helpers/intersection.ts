import type {
  LineSegmentElement,
  ProjectLayerData,
  ProjectProjection,
} from '../../../src/types/project';
import type { Page } from '@playwright/test';
import { geodesicDestination, geodesicInverse } from '../../../src/services/geodesy';
import { expect, fixtureProject, openApp } from '../fixtures';

/** An editable intersection line from Start through the imposed point, and a snap target. */
function intersectionData(
  targetMode: LineSegmentElement['mode'],
  targetShape: 'line' | 'circle' | 'polygon'
): ProjectLayerData {
  const data: ProjectLayerData = {
    circles: [],
    polygons: [],
    notes: [],
    points: [
      { id: 'start', name: 'Start', coordinates: { lat: 45, lon: 2 } },
      { id: 'through', name: 'Imposed point', coordinates: { lat: 46, lon: 2 } },
      {
        id: 'end',
        name: 'Endpoint',
        coordinates: { lat: 47, lon: 2 },
        construction: { lineId: 'editable' },
      },
    ],
    lineSegments: [
      {
        id: 'editable',
        name: 'Editable intersection',
        mode: 'intersection',
        center: { lat: 45, lon: 2 },
        intersectionPoint: { lat: 46, lon: 2 },
        endpoint: { lat: 47, lon: 2 },
        color: '#e53935',
      },
      {
        id: 'target',
        name: 'Snap target',
        mode: targetMode,
        center: { lat: 48, lon: 1 },
        endpoint: { lat: 48, lon: 3 },
        longitude: 48,
        distance: 149,
        azimuth: 90,
        intersectionPoint: { lat: 48, lon: 2 },
      },
    ],
  };
  if (targetShape !== 'line') {
    data.lineSegments = data.lineSegments.slice(0, 1);
    if (targetShape === 'circle') {
      data.circles = [
        { id: 'target', name: 'Snap target', center: { lat: 47, lon: 2 }, radius: 110 },
      ];
    } else {
      data.points.push(
        { id: 'vertex-a', name: 'A', coordinates: { lat: 48, lon: 1 } },
        { id: 'vertex-b', name: 'B', coordinates: { lat: 48, lon: 3 } },
        { id: 'vertex-c', name: 'C', coordinates: { lat: 49, lon: 2 } }
      );
      data.polygons = [
        { id: 'target', name: 'Snap target', pointIds: ['vertex-a', 'vertex-b', 'vertex-c'] },
      ];
    }
  }
  return data;
}

/**
 * Opens the app on the intersection project, centred on lat 47, lon 2 at zoom 6: one boot.
 * `edit` may change the data first.
 */
export async function seedIntersectionProject(
  page: Page,
  projection: ProjectProjection = 'mercator',
  targetMode: LineSegmentElement['mode'] = 'coordinate',
  targetShape: 'line' | 'circle' | 'polygon' = 'line',
  edit?: (data: ProjectLayerData) => void
) {
  const data = intersectionData(targetMode, targetShape);
  edit?.(data);
  const project = {
    ...fixtureProject({
      data,
      viewData: { topPanelOpen: true, sidePanelOpen: false, mapView: { lat: 47, lon: 2, zoom: 6 } },
    }),
    projection,
  };
  await openApp(page, { projects: [project] });
  await expect(page.locator('#map canvas').first()).toBeVisible();
}

/** The snap target is itself an intersection line, whose endpoint the editable line can join. */
export async function seedReciprocalIntersectionProject(page: Page, projection: ProjectProjection) {
  const start = { lat: 48, lon: 0 };
  const through = { lat: 48, lon: 1 };
  const endpoint =
    projection === 'geodesic'
      ? geodesicDestination(through, geodesicInverse(start, through).finalBearing, 200_000)
      : { lat: 48, lon: 3 };
  await seedIntersectionProject(page, projection, 'intersection', 'line', (data) => {
    const target = data.lineSegments.find((line) => line.id === 'target')!;
    target.center = start;
    target.intersectionPoint = through;
    target.endpoint = endpoint;
  });
  return endpoint;
}
