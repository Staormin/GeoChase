import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function openIntersectionModal(page: Page) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.locator('.construction-menu').getByText('Intersection', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

// Creating intersection lines, their endpoint and the distance checks: intersection-distance.spec.ts.
test('the intersection form requires both points, and closes with Cancel or Escape', async ({
  page,
  blankProject,
}) => {
  let dialog = await openIntersectionModal(page);
  await expect(dialog.locator('.v-card-title')).toHaveText('Intersection Line');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    page.getByText('Please select both start and intersection points', { exact: true })
  ).toBeVisible();
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  dialog = await openIntersectionModal(page);
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('[data-layer-type="lineSegment"]')).toHaveCount(0);
});
