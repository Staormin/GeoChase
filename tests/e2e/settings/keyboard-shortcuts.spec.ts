import { expect, test } from '../fixtures';

// Escape closing each drawing window is covered by ui/floating-dialog.spec.ts, and Escape leaving
// navigation or free-hand drawing by ui/navigation-bar.spec.ts.
test.describe('Keyboard Shortcuts', () => {
  test.describe('Enter Key', () => {
    test('should submit circle form with enter key', async ({ page, blankProject }) => {
      // Open circle modal
      await page.locator('[data-testid="draw-circle-btn"]').click();

      const dialog = page.locator('.v-dialog');

      // Select coordinate
      await dialog.locator('.v-select').first().click();
      await page.locator('.v-select__content .v-list-item').first().click();

      // Set radius
      const radiusInput = dialog.locator('input[type="number"]').first();
      await radiusInput.fill('1');
      await page.waitForTimeout(300);

      // Press enter
      await page.keyboard.press('Enter');

      // The form is submitted: the modal closes and the circle is listed
      await expect(page.locator('.v-dialog')).not.toBeVisible();
      await expect(page.locator('.layer-item[data-layer-type="circle"]')).toHaveCount(1);
    });

    test('should submit point form with enter key', async ({ page, blankProject }) => {
      // Open point modal
      await page.locator('[data-testid="draw-point-btn"]').click();

      // Fill in coordinates
      await page.locator('input[placeholder*="48.8566"]').fill('48.8566, 2.3522');
      await page.waitForTimeout(300);

      // Press enter
      await page.keyboard.press('Enter');

      // The form is submitted: the modal closes and the point joins the fixture's three
      await expect(page.locator('.v-dialog')).not.toBeVisible();
      await expect(page.locator('.layer-item[data-layer-type="point"]')).toHaveCount(4);
    });
  });
});
