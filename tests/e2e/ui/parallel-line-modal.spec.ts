import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// Helper to open parallel line modal
async function openParallelLineModal(page: Page) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.getByText('Parallel Line', { exact: true }).click();
  await expect(page.locator('.v-dialog')).toBeVisible();
}

test.describe('Parallel Line Modal', () => {
  test('should show error when submitting without latitude', async ({ page, blankProject }) => {
    await openParallelLineModal(page);

    // Click submit without selecting latitude
    await page
      .locator('button')
      .filter({ hasText: /Add|Ajouter/i })
      .click();

    // Should show error toast
    await expect(page.locator('.v-snackbar, .v-alert')).toBeVisible();
  });

  test('creates a named parallel from a saved latitude, lists it and reopens it for editing', async ({
    page,
    blankProject,
  }) => {
    await openParallelLineModal(page);

    // Enter name
    const nameInput = page.locator('.v-dialog input').first();
    await nameInput.fill('My Parallel');

    // Select latitude from dropdown (saved coordinates from the fixture)
    const latitudeSelect = page.locator('.v-dialog .v-select').first();
    await latitudeSelect.click();
    await page.locator('.v-select__content .v-list-item, .v-list .v-list-item').first().click();

    // Submit the form
    await page
      .locator('button')
      .filter({ hasText: /Add|Ajouter/i })
      .click();

    // Modal closes, a success toast appears and the parallel is listed in the sidebar
    await expect(page.locator('.v-dialog')).not.toBeVisible();
    await expect(page.locator('.v-snackbar').filter({ hasText: /created|créé/i })).toBeVisible();
    const parallelItem = page.locator('.layer-item').filter({ hasText: 'My Parallel' });
    await expect(parallelItem).toBeVisible();

    // Editing reopens the dialog with an Edit title and a Save button
    await parallelItem.locator('.mdi-dots-vertical').click();
    await page
      .locator('.v-list-item')
      .filter({ hasText: /Edit|Modifier/i })
      .click();
    const dialog = page.locator('.v-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.v-card-title')).toContainText(/Edit|Modifier/i);
    await expect(dialog.locator('button').filter({ hasText: /Save|Enregistrer/i })).toBeVisible();
  });
});
