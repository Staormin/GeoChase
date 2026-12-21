import type { MapContainer } from '../../../src/composables/useMap';
import type { Page } from '@playwright/test';
import type { Point } from 'ol/geom';
import type VectorLayer from 'ol/layer/Vector';
import type VectorSource from 'ol/source/Vector';
import type { Style } from 'ol/style';
import { expect, test } from '../fixtures';

/** The place shown on the map by the address search, and the map view. */
async function searchMarker(page: Page) {
  return page.evaluate(() => {
    const element = document.querySelector('#map') as HTMLElement & {
      __vueParentComponent?: { provides: Record<symbol, MapContainer> };
    };
    const provides = element.__vueParentComponent!.provides;
    const key = Object.getOwnPropertySymbols(provides).find(
      (symbol) => symbol.description === 'mapContainer'
    )!;
    const map = provides[key]!.map.value!;
    const layer = map
      .getLayers()
      .getArray()
      .find((item) => item.getClassName() === 'search-marker-layer') as
      VectorLayer<VectorSource> | undefined;
    const feature = layer?.getSource()?.getFeatures()[0];
    if (!feature) return null;
    return {
      coordinates: (feature.getGeometry() as Point).getCoordinates(),
      label: (feature.getStyle() as Style).getText()?.getText(),
      center: map.getView().getCenter()!,
      zoom: map.getView().getZoom()!,
    };
  });
}

test('ignores blank input and keeps the results closed when cleared during a search', async ({
  page,
  blankProject,
}) => {
  const searchInput = page.getByRole('textbox', { name: 'Enter address or place name' });
  const endpoint = '**/geocodage/completion?**';
  let requests = 0;
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route(endpoint, async (route) => {
    requests++;
    await responseGate;
    await route.fulfill({
      json: { results: [{ fulltext: 'Paris', x: 2.3522, y: 48.8566, kind: 'municipality' }] },
    });
  });

  // Whitespace only never searches: wait out the 300 ms debounce before the negative checks.
  await searchInput.fill(' '.repeat(3));
  await page.waitForTimeout(500);
  expect(requests).toBe(0);
  await expect(page.locator('.v-menu .v-list')).not.toBeVisible();

  // Clear the field while the request is in flight, then deliver its late response.
  const request = page.waitForRequest(endpoint);
  await searchInput.fill('Paris');
  await request;
  await searchInput.clear();
  await expect(searchInput).toHaveValue('');
  const response = page.waitForResponse(endpoint);
  releaseResponse();
  await (await response).finished();
  // Allow the fetch continuation and menu transition to finish before the negative check.
  await page.waitForTimeout(500);
  await expect(page.locator('.v-menu .v-list')).not.toBeVisible();
});

test('shows the chosen place on the map and closes the suggestions', async ({
  page,
  blankProject,
}) => {
  const paris = { fulltext: '5 Avenue Anatole France 75007 Paris', x: 2.2945, y: 48.8584 };
  const lyon = { fulltext: 'Lyon', x: 4.8357, y: 45.764, kind: 'municipality' };
  await page.route('**/geocodage/completion?**', (route) => {
    const text = new URL(route.request().url()).searchParams.get('text');
    return route.fulfill({ json: { results: text === 'Lyon' ? [lyon] : [paris, lyon] } });
  });
  const searchInput = page.getByRole('textbox', { name: 'Enter address or place name' });
  const suggestions = page.locator('.v-menu .v-list');
  await searchInput.fill('Anatole France');
  await suggestions.getByText('5 Avenue Anatole France 75007 Paris').click();

  await expect(suggestions).not.toBeVisible();
  await expect(searchInput).toHaveValue('5 Avenue Anatole France 75007 Paris');
  await expect
    .poll(async () => (await searchMarker(page))?.label)
    .toBe('5 Avenue Anatole France 75007 Paris');
  const shown = (await searchMarker(page))!;
  expect(shown.center).toEqual(shown.coordinates);
  expect(shown.zoom).toBeGreaterThanOrEqual(15);
  // Showing the chosen name must not search again or reopen the list.
  await page.waitForTimeout(500);
  await expect(suggestions).not.toBeVisible();

  // Clicking elsewhere keeps the place on the map; the field reopens the same choices.
  await page.locator('#map').click({ position: { x: 900, y: 450 } });
  expect(await searchMarker(page)).not.toBeNull();
  await searchInput.click();
  await expect(suggestions.getByText('Lyon')).toBeVisible();
  await page.keyboard.press('Escape');

  // Enter picks the first suggestion of a new search.
  await searchInput.fill('Lyon');
  await expect(suggestions).toBeVisible();
  await searchInput.press('Enter');
  await expect(suggestions).not.toBeVisible();
  await expect.poll(async () => (await searchMarker(page))?.label).toBe('Lyon');

  // Clearing the field removes the place.
  await searchInput.clear();
  await expect.poll(() => searchMarker(page)).toBeNull();
});
