import type { ProjectData } from '../../../src/types/project';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function savedProject(page: Page): Promise<ProjectData> {
  return page.evaluate(() => {
    const projects: ProjectData[] = JSON.parse(localStorage.getItem('geochase_projects')!);
    return projects.find(
      (project) => project.id === localStorage.getItem('geochase_activeProjectId')
    )!;
  });
}

function basemap(page: Page) {
  return page.getByRole('combobox', { name: 'Map Provider' });
}

async function selectRegion(page: Page, name: 'France' | 'Worldwide') {
  await page.getByTestId('project-region-select').locator('.v-select__menu-icon').click();
  await page.getByRole('option', { name, exact: true }).click();
}

/** French services must never be asked for places outside France. */
function forbidFrenchServices(page: Page) {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (
      /data\.geopf\.fr\/(?:geocodage|navigation|altimetrie)|geo\.api\.gouv\.fr/.test(request.url())
    )
      calls.push(request.url());
  });
  return calls;
}

test('a worldwide project searches, names and routes places outside France', async ({
  page,
  cleanState,
}) => {
  test.setTimeout(60_000);
  const frenchCalls = forbidFrenchServices(page);
  await page.route('https://photon.komoot.io/api/**', (route) =>
    route.fulfill({
      json: {
        features: [
          {
            type: 'Feature',
            properties: { name: 'Brandenburger Tor', city: 'Berlin', country: 'Germany' },
            geometry: { type: 'Point', coordinates: [13.3777, 52.5163] },
          },
        ],
      },
    })
  );
  await page.route('https://photon.komoot.io/reverse?**', (route) =>
    route.fulfill({
      json: {
        features: [
          {
            type: 'Feature',
            properties: { name: 'Unter den Linden', postcode: '10117', city: 'Berlin' },
            geometry: { type: 'Point', coordinates: [13.38, 52.517] },
          },
        ],
      },
    })
  );

  // The region is chosen at creation; France stays the default.
  await expect(page.getByTestId('project-region-select')).toContainText('France');
  await page.getByTestId('project-name-input').locator('input').fill('Berlin hunt');
  await selectRegion(page, 'Worldwide');
  await expect(
    page.getByText('OpenStreetMap addresses and routes, in every country.')
  ).toBeVisible();
  await page.getByTestId('create-project-btn').click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect((await savedProject(page)).region).toBe('world');
  // IGN tiles stop at the border.
  await expect(basemap(page)).toHaveValue('Google - Plan');

  const search = page.getByRole('textbox', { name: 'Enter address or place name' });
  const searchRequest = page.waitForRequest('https://photon.komoot.io/api/**');
  await search.fill('Brandenburger Tor');
  expect(new URL((await searchRequest).url()).searchParams.get('q')).toBe('Brandenburger Tor');
  const result = page.locator('.v-menu .v-list-item').filter({ hasText: 'Brandenburger Tor' });
  await expect(result).toContainText('Berlin, Germany');
  await result.click();
  await expect(page.locator('.v-menu .v-list')).not.toBeVisible();
  await expect(search).toHaveValue('Brandenburger Tor');

  // A point added without a name is named after its town by the worldwide service.
  await page.locator('#map').click({ button: 'right', position: { x: 900, y: 450 } });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.layer-item-name').getByText('Berlin', { exact: true })).toBeVisible();

  await page.locator('#map').click({ button: 'right', position: { x: 600, y: 300 } });
  await dialog.getByRole('textbox', { name: 'Point Name' }).fill('Square');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.layer-item-name').getByText('Square', { exact: true })).toBeVisible();
  await page.reload();
  await expect(basemap(page)).toHaveValue('Google - Plan');

  await page.route('https://valhalla1.openstreetmap.de/route', (route) =>
    route.fulfill({
      json: {
        trip: {
          summary: { length: 2.008, time: 1539 },
          legs: [{ shape: 'w{idcBgiooXgiBw_W' }],
        },
      },
    })
  );
  await page.getByTestId('draw-route-btn').click();
  await expect(page.getByText(/Worldwide/)).toBeVisible();
  await page.getByRole('combobox', { name: 'Departure', exact: true }).press('Enter');
  await page
    .getByRole('listbox', { name: 'Departure', exact: true })
    .getByRole('option', { name: 'Berlin', exact: true })
    .click();
  await page.getByRole('combobox', { name: 'Arrival', exact: true }).press('Enter');
  await page
    .getByRole('listbox', { name: 'Arrival', exact: true })
    .getByRole('option', { name: 'Square', exact: true })
    .click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('Berlin walk');
  const routeRequest = page.waitForRequest('https://valhalla1.openstreetmap.de/route');
  await page.getByRole('button', { name: 'Calculate and save', exact: true }).click();
  expect((await routeRequest).postDataJSON()).toMatchObject({ costing: 'pedestrian' });
  const row = page.locator('[data-layer-type="route"]').filter({ hasText: 'Berlin walk' });
  await expect(row).toContainText('2.01 km');

  expect(frenchCalls).toEqual([]);
});

test('the region can be changed later in the project settings', async ({ page, blankProject }) => {
  await expect(basemap(page)).toHaveValue('Geoportail (IGN)');
  await page.getByTestId('save-menu-btn').click();
  await page.getByTestId('project-settings-btn').click();
  await expect(page.getByTestId('project-region-select')).toContainText('France');
  await selectRegion(page, 'Worldwide');
  await page.getByTestId('save-project-settings-btn').click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect.poll(async () => (await savedProject(page)).region).toBe('world');
  expect((await savedProject(page)).data.points).toHaveLength(3);
  await expect(basemap(page)).toHaveValue('Google - Plan');

  await page.getByTestId('save-menu-btn').click();
  await page.getByTestId('project-settings-btn').click();
  await selectRegion(page, 'France');
  await page.getByTestId('save-project-settings-btn').click();
  await expect.poll(async () => (await savedProject(page)).region).toBe('france');
  await expect(basemap(page)).toHaveValue('Geoportail (IGN)');
});
