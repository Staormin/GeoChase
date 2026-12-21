import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// Fixture provides 3 points: Paris (48.8566, 2.3522), London (51.5074, -0.1278), Berlin (52.52, 13.405)

/** Opens the bearings modal from the context menu of Paris, the first point. */
async function openBearings(page: Page) {
  await page.locator('.mdi-dots-vertical').first().click();
  await page
    .locator('.v-list-item')
    .filter({ hasText: /Bearings|Azimuts/i })
    .click();
  await expect(page.locator('.v-dialog')).toBeVisible();
}

test.describe('Bearings Modal', () => {
  test('opens from the point menu with its title, source coordinates and a bearings table sorted by distance', async ({
    page,
    blankProject,
  }) => {
    await openBearings(page);
    const modal = page.locator('.v-dialog');

    await expect(page.locator('.v-card-title')).toContainText(/Bearings|Azimuts/i);

    // Paris coordinates in the info box
    await expect(modal.locator('.bg-blue-50')).toBeVisible();
    await expect(modal.locator('.bg-blue-50')).toContainText('48.');
    await expect(modal.locator('.bg-blue-50')).toContainText('2.');

    // Table with its column headers and data rows
    await expect(modal.locator('.v-table')).toBeVisible();
    await expect(modal.locator('th').filter({ hasText: /point/i })).toBeVisible();
    const distanceHeader = modal.locator('th').filter({ hasText: /distance/i });
    await expect(distanceHeader).toBeVisible();
    await expect(
      modal
        .locator('th')
        .filter({ hasText: /Azimuth|azimut/i })
        .first()
    ).toBeVisible();
    await expect(modal.locator('tbody tr').first()).toBeVisible();

    // Sorted by distance by default
    await expect(distanceHeader.locator('.mdi-arrow-up, .mdi-arrow-down')).toBeVisible();
  });

  test('clicking the distance, name and azimuth headers sorts by that column', async ({
    page,
    blankProject,
  }) => {
    await openBearings(page);
    const modal = page.locator('.v-dialog');
    const sortIcon = '.mdi-arrow-up, .mdi-arrow-down';

    // Clicking the current column toggles its direction
    const distanceHeader = modal.locator('th').filter({ hasText: /distance/i });
    await distanceHeader.click();
    await expect(distanceHeader.locator(sortIcon)).toBeVisible();

    const nameHeader = modal.locator('th').filter({ hasText: /point/i });
    await nameHeader.click();
    await expect(nameHeader.locator(sortIcon)).toBeVisible();

    // The first azimuth header (not inverse)
    const azimuthHeader = modal
      .locator('th')
      .filter({ hasText: /Azimuth|azimut/i })
      .first();
    await azimuthHeader.click();
    await expect(azimuthHeader.locator(sortIcon)).toBeVisible();
  });

  test.describe('Closing Modal', () => {
    test('should close modal with close button', async ({ page, blankProject }) => {
      await openBearings(page);

      await page
        .locator('button')
        .filter({ hasText: /Close|Fermer/i })
        .click();

      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });

    test('should close modal with X button', async ({ page, blankProject }) => {
      await openBearings(page);

      await page.locator('.v-dialog').locator('.mdi-close').click();

      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });

    test('should close modal when clicking a point row', async ({ page, blankProject }) => {
      await openBearings(page);

      await page.locator('.v-dialog').locator('tbody tr').first().click();

      // Modal should be closed (navigated to point)
      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });
  });
});
