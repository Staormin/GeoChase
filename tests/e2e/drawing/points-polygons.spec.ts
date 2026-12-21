import type { Page } from '@playwright/test';
import { expect, fixtureProject, openApp, test } from '../fixtures';

async function deleteRow(page: Page, id: string) {
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator(`[data-layer-id="${id}"] .layer-item-actions button`).click();
  await page.getByText('Delete', { exact: true }).click();
}

// Selects every point offered: the fixture's Paris, London and Berlin.
async function addPolygon(page: Page, name?: string) {
  await page.getByRole('button', { name: 'Polygon', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (name) await dialog.getByRole('textbox', { name: 'Polygon Name', exact: true }).fill(name);
  const chips = dialog.locator('.v-chip');
  await expect(chips).toHaveCount(3);
  for (const chip of await chips.all()) await chip.click();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

test.describe('Points and Polygons', () => {
  test('creates a point with a custom name and coordinates', async ({ page, blankProject }) => {
    // Exercise the generic fallback without relying on the external address service.
    await page.route('**/geocodage/reverse?*', (route) =>
      route.fulfill({ json: { type: 'FeatureCollection', features: [] } })
    );
    await page.getByTestId('draw-point-btn').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Point Name', exact: true }).fill('Eiffel Tower');
    await dialog.getByRole('textbox', { name: 'Coordinates', exact: true }).fill('48.8584, 2.2945');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(
      page.locator('.layer-item-name').filter({ hasText: 'Eiffel Tower' })
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem('geochase_projects')!)[0].data.points.find(
              (point: { name: string }) => point.name === 'Eiffel Tower'
            )?.coordinates
        )
      )
      .toEqual({ lat: 48.8584, lon: 2.2945 });
  });

  test('deletes a point', async ({ page, blankProject }) => {
    await deleteRow(page, 'point-3');
    await expect(page.locator('[data-layer-type="point"]')).toHaveCount(2);
    await expect(page.locator('.layer-item-name').filter({ hasText: 'Berlin' })).toHaveCount(0);
  });

  test('creates polygons from saved points, with a generated or a custom name', async ({
    page,
    blankProject,
  }) => {
    const names = page.locator('[data-layer-type="polygon"] .layer-item-name');
    await addPolygon(page);
    await expect(names).toHaveText(['Polygon 1']);
    await addPolygon(page, 'Triangle Area');
    await expect(names.filter({ hasText: 'Triangle Area' })).toBeVisible();
    await expect(names).toHaveCount(2);
  });

  test('deletes a polygon and keeps its points', async ({ page }) => {
    const project = fixtureProject();
    project.data.points = project.data.points.map((point) => ({
      ...point,
      polygonIds: ['polygon'],
    }));
    project.data.polygons = [
      { id: 'polygon', name: 'Triangle', pointIds: ['point-1', 'point-2', 'point-3'] },
    ];
    await openApp(page, { projects: [project] });
    await expect(page.locator('[data-layer-id="polygon"]')).toBeVisible();
    await deleteRow(page, 'polygon');
    await expect(page.locator('[data-layer-type="polygon"]')).toHaveCount(0);
    await expect(page.locator('[data-layer-type="point"]')).toHaveCount(3);
  });
});
