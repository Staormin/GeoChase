import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// Mock Overpass API response with sample locations
const mockOverpassResponse = `<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6">
  <node id="1" lat="48.8584" lon="2.2945">
    <tag k="name" v="Tour Eiffel"/>
    <tag k="tourism" v="attraction"/>
  </node>
  <node id="2" lat="48.8606" lon="2.3376">
    <tag k="name" v="Musée du Louvre"/>
    <tag k="tourism" v="museum"/>
  </node>
  <node id="3" lat="48.8530" lon="2.3499">
    <tag k="name" v="Notre-Dame"/>
    <tag k="historic" v="cathedral"/>
  </node>
  <node id="4" lat="48.8738" lon="2.2950">
    <tag k="name" v="Arc de Triomphe"/>
    <tag k="historic" v="monument"/>
  </node>
  <node id="5" lat="48.8867" lon="2.3431">
    <tag k="name" v="Sacré-Cœur"/>
    <tag k="amenity" v="place_of_worship"/>
  </node>
</osm>`;

// Mock elevation API response
const mockElevationResponse = {
  elevations: [
    { lat: 48.8584, lon: 2.2945, z: 33 },
    { lat: 48.8606, lon: 2.3376, z: 35 },
    { lat: 48.853, lon: 2.3499, z: 42 },
    { lat: 48.8738, lon: 2.295, z: 55 },
    { lat: 48.8867, lon: 2.3431, z: 130 },
  ],
};

const ELEVATION_URL = '**/data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';

/** Searches around the fixture's Paris point (point-1) through its "Location near" menu item. */
async function openSearchPanel(page: Page) {
  await page.locator('[data-layer-id="point-1"] .layer-item-actions button').click();
  await page
    .locator('.v-list-item')
    .filter({ hasText: /Location near|Rechercher/i })
    .click();

  // The table only renders once the mocked results have arrived.
  await expect(page.locator('tbody tr').first()).toBeVisible();
}

test.describe('Search Results Table', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/interpreter', (route) =>
      route.fulfill({ status: 200, contentType: 'application/xml', body: mockOverpassResponse })
    );
    await page.route(ELEVATION_URL, (route) => route.fulfill({ json: mockElevationResponse }));
  });

  test('shows results with their controls, flies to a clicked result and closes with the back button', async ({
    page,
    blankProject,
  }) => {
    await openSearchPanel(page);

    // Panel header and sidebar controls
    await expect(page.locator('text=/Results|Résultats/i').first()).toBeVisible();
    await expect(page.locator('.mdi-arrow-left').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide notebook', exact: true })).toBeVisible();

    // Table: headers, then name, distance and elevation of each row with its type buttons
    await expect(page.locator('th').first()).toBeVisible();
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow.locator('td').first()).toBeVisible();
    await expect(firstRow.locator('td').nth(1)).toContainText(/km/i);
    await expect(firstRow.locator('td').nth(2)).toContainText(/m/i);
    await expect(firstRow).toHaveClass(/cursor-pointer/);
    await expect(firstRow.locator('.mdi-plus').first()).toBeVisible();
    await expect(firstRow.locator('.mdi-minus').first()).toBeVisible();

    // Filters
    await expect(page.getByRole('textbox', { name: /Filter by Name|Filtrer/i })).toBeVisible();
    await expect(page.locator('text=/Include Types|Types inclus/i').first()).toBeVisible();
    await expect(page.locator('text=/Exclude Types|Types exclus/i').first()).toBeVisible();
    await expect(
      page.locator('text=/Search Distance|Distance de recherche/i').first()
    ).toBeVisible();
    await expect(page.locator(String.raw`text=/\d+\.?\d*\s*km/i`).first()).toBeVisible();
    await expect(page.getByRole('slider').first()).toBeVisible();
    await expect(page.locator("text=/Altitude Range|Plage d'altitude/i").first()).toBeVisible();
    await expect(page.locator(String.raw`text=/\d+\s*m\s*-\s*\d+\s*m/i`).first()).toBeVisible();

    // Clicking a result flies the map to it.
    await firstRow.click();
    await expect(page.locator('.v-snackbar').filter({ hasText: 'Navigating to' })).toBeVisible();

    await page.locator('.mdi-arrow-left').first().click();
    await expect(page.locator('text=/Results|Résultats/i').first()).not.toBeVisible();
  });

  test('should display zero elevation', async ({ page, blankProject }) => {
    await page.route(ELEVATION_URL, (route) =>
      route.fulfill({
        json: {
          elevations: mockElevationResponse.elevations.map((point) => ({ ...point, z: 0 })),
        },
      })
    );
    await openSearchPanel(page);
    await expect(page.locator('tbody tr').first().locator('td').nth(2)).toHaveText('0 m');
  });

  test('should display fallback elevation when IGN is unavailable', async ({
    page,
    blankProject,
  }) => {
    await page.route(ELEVATION_URL, (route) => route.abort());
    await page.route('**/api.open-meteo.com/v1/elevation?**', (route) => {
      const latitude = new URL(route.request().url()).searchParams.get('latitude')!;
      const count = latitude.split(',').length;
      return route.fulfill({ json: { elevation: Array.from({ length: count }, () => 12) } });
    });
    await openSearchPanel(page);
    await expect(page.locator('tbody tr').first().locator('td').nth(2)).toHaveText('12 m');
  });

  test('should filter results by name', async ({ page, blankProject }) => {
    await openSearchPanel(page);

    // Get initial row count
    const rows = page.locator('tbody tr');
    const initialCount = await rows.count();
    expect(initialCount).toBeGreaterThanOrEqual(1);

    // Filter by non-matching name to show no results
    const filterInput = page.getByRole('textbox', { name: /Filter by Name|Filtrer/i });
    await filterInput.fill('xyz_nonexistent');
    await expect(filterInput).toHaveValue('xyz_nonexistent');

    // Should have no results or fewer results
    await expect.poll(() => rows.count()).toBeLessThan(initialCount);
  });

  test('sorts by name ascending first and toggles the direction on each header click', async ({
    page,
    blankProject,
  }) => {
    // Only Notre-Dame lies within the default search distance: sort three nearby places instead.
    const nearby = ['Tour Saint-Jacques', 'Conciergerie', 'Hôtel de Ville'].map(
      (name, index) =>
        `<node id="${index + 1}" lat="${48.856 + index / 1000}" lon="2.351"><tag k="name" v="${name}"/><tag k="historic" v="monument"/></node>`
    );
    await page.route('**/api/interpreter', (route) =>
      route.fulfill({
        contentType: 'application/xml',
        body: `<?xml version="1.0" encoding="UTF-8"?><osm version="0.6">${nearby.join('')}</osm>`,
      })
    );
    await openSearchPanel(page);
    const nameHeader = page.locator('th').first();
    // The name cell also shows the type below the name: compare the names only.
    const names = () =>
      page
        .locator('tbody tr')
        .evaluateAll((rows) =>
          rows.map((row) => row.querySelector('td')!.firstElementChild!.textContent!.trim())
        );
    const sorted = (descending: boolean) =>
      names().then((list) => {
        const expected = list.toSorted((a, b) => a.localeCompare(b));
        if (descending) expected.reverse();
        return list.length === 3 && list.join('|') === expected.join('|');
      });

    await expect(nameHeader.locator('.mdi-sort-ascending')).toBeVisible();
    await expect.poll(() => sorted(false)).toBe(true);
    await nameHeader.click();
    await expect(nameHeader.locator('.mdi-sort-descending')).toBeVisible();
    await expect.poll(() => sorted(true)).toBe(true);
    await nameHeader.click();
    await expect(nameHeader.locator('.mdi-sort-ascending')).toBeVisible();
    await expect.poll(() => sorted(false)).toBe(true);
  });
});
