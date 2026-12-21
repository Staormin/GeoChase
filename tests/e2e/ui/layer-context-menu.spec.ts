import { expect, test } from '../fixtures';

// The fixture's first point (Paris) heads the sidebar: its menu is the first one.
test.describe('Layer Context Menu', () => {
  test('should toggle visibility when clicking hide/show', async ({ page, blankProject }) => {
    await page.locator('.mdi-dots-vertical').first().click();

    await page
      .locator('.v-list-item')
      .filter({ hasText: /Hide|Masquer/i })
      .click();

    // Should show success toast
    await expect(page.locator('.v-snackbar').first()).toBeVisible();
  });

  test('should open note modal when clicking add note', async ({ page, blankProject }) => {
    await page.locator('.mdi-dots-vertical').first().click();

    await page.locator('.v-list-item').filter({ hasText: /note/i }).click();

    await expect(page.locator('.v-dialog')).toBeVisible();
  });

  test('the point menu offers delete, bearings and location search, and edit opens the edit modal', async ({
    page,
    blankProject,
  }) => {
    await page.locator('.mdi-dots-vertical').first().click();

    const items = page.locator('.v-list-item');
    await expect(items.filter({ hasText: /Delete|Supprimer/i })).toBeVisible();
    await expect(items.filter({ hasText: /Bearings|Azimuts/i })).toBeVisible();
    await expect(items.filter({ hasText: /Location near|Rechercher/i })).toBeVisible();

    await items.filter({ hasText: /Edit|Modifier/i }).click();

    await expect(page.locator('.v-dialog')).toBeVisible();
  });
});
