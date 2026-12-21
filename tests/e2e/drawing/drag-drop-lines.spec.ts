import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// The fixture's point rows: Paris, London and Berlin.
function pointRow(page: Page, name: string) {
  return page
    .locator('.layer-item[data-layer-type="point"]')
    .filter({ has: page.locator('.layer-item-name', { hasText: name }) });
}

test.describe('Drag and Drop Lines', () => {
  test('dragging a point onto others creates lines named after both points', async ({
    page,
    blankProject,
  }) => {
    const paris = pointRow(page, 'Paris');
    await paris.dragTo(pointRow(page, 'London'));
    await expect(page.locator('.v-snackbar').first()).toBeVisible();
    await expect(
      page
        .locator('.layer-item-name')
        .filter({ hasText: /Paris[^\n\r\u2028\u2029\u2192]*\u2192.*London/ })
    ).toBeVisible();

    await paris.dragTo(pointRow(page, 'Berlin'));
    await expect(page.locator('.layer-item-name').filter({ hasText: /→/ })).toHaveCount(2);
  });

  test('should not create line when dropping on same point', async ({ page, blankProject }) => {
    const parisPoint = pointRow(page, 'Paris');

    // Try to drag to itself (shouldn't create anything)
    await parisPoint.dragTo(parisPoint);
    await page.waitForTimeout(300);

    // Lines section should not appear
    await expect(
      page.locator('.layers-section-title').filter({ hasText: /Line|Ligne/i })
    ).not.toBeVisible();
  });
});
