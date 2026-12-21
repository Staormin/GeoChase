import { expect, test } from '../fixtures';

test.describe('Sidebar UI', () => {
  // Fixture provides 3 points: Paris, London, Berlin
  test('the layer filter matches names, shows an empty state and clears', async ({
    page,
    blankProject,
  }) => {
    await expect(page.locator('.layers-panel-title')).toBeVisible();
    const search = page.locator('.layers-search input');

    await search.fill('Paris');
    await expect(page.locator('.layer-item-name').filter({ hasText: 'Paris' })).toBeVisible();
    await expect(page.locator('.layer-item-name').filter({ hasText: 'London' })).not.toBeVisible();
    await expect(page.locator('.layer-item-name').filter({ hasText: 'Berlin' })).not.toBeVisible();

    await search.fill('xyz123nonexistent');
    await expect(page.locator('.layers-empty')).toBeVisible();

    await page.locator('.layers-search .mdi-close-circle').click();
    await expect(page.locator('.layer-item-name').filter({ hasText: 'London' })).toBeVisible();
  });

  test('should toggle all points visibility', async ({ page, blankProject }) => {
    // Click hide all button (eye icon in the points section header)
    await page.locator('.layers-section-header').locator('.mdi-eye, .mdi-eye-off').first().click();

    const points = page.locator('[data-layer-type="point"]');
    await expect(points).toHaveCount(3);
    await expect(page.locator('[data-layer-type="point"].layer-item-hidden')).toHaveCount(3);
    await page.getByTitle('Show all points', { exact: true }).click();
    await expect(page.locator('[data-layer-type="point"].layer-item-hidden')).toHaveCount(0);
  });

  test('a new circle gets its own section showing its radius', async ({ page, blankProject }) => {
    // Create a circle with specific radius
    await page.getByTestId('draw-circle-btn').click();
    const dialog = page.locator('.v-dialog');
    await dialog.locator('.v-select').first().click();
    await page.locator('.v-select__content .v-list-item').first().click();
    await dialog.locator('input[type="number"]').first().fill('5');
    await page
      .locator('button')
      .filter({ hasText: /Add|Ajouter/i })
      .click();

    await expect(
      page.locator('.layers-section-title').filter({ hasText: /Circle|Cercle/i })
    ).toBeVisible();
    await expect(page.locator('[data-layer-type="circle"] .layer-item-type')).toHaveText(
      'Radius : 5.000 km'
    );
  });
});
