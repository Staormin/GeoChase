import { expect, test } from '../fixtures';

// Opening each drawing dialog and closing it with Escape is covered by ui/floating-dialog.spec.ts,
// and creating points or circles by the drawing specs.
test('Cancel closes the point dialog and the line dialog refuses to add a line without points', async ({
  page,
  blankProject,
}) => {
  const dialog = page.locator('.v-dialog');
  await page.locator('[data-testid="draw-point-btn"]').click();
  await expect(dialog).toBeVisible();
  await page
    .locator('button')
    .filter({ hasText: /Cancel|Annuler/i })
    .click();
  await expect(dialog).not.toBeVisible();

  await page.locator('[data-testid="draw-line-btn"]').click();
  await expect(dialog).toBeVisible();
  await page
    .locator('button')
    .filter({ hasText: /Add|Ajouter/i })
    .click();
  await expect(
    page.locator('.v-snackbar').filter({ hasText: 'Invalid coordinates' })
  ).toBeVisible();
  await expect(dialog).toBeVisible();
});
