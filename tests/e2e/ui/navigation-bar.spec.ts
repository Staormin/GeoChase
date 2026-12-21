import type { Page } from '@playwright/test';
import { expect, fixtureProject, openApp, test } from '../fixtures';

/** Opens a project holding a circle around Paris, then navigates it from its context menu. */
async function navigateCircle(page: Page) {
  const project = fixtureProject();
  project.data.circles = [
    {
      id: 'circle-1',
      name: 'Paris circle',
      center: { lat: 48.8566, lon: 2.3522 },
      radius: 1,
      createdAt: 1,
    },
  ];
  await openApp(page, { projects: [project] });
  await expect(page.locator('.navigation-bar')).not.toBeVisible();

  const circleItem = page.locator('.layer-item[data-layer-type="circle"]').first();
  await circleItem.locator('.mdi-dots-vertical').click();
  await page
    .locator('.v-list-item')
    .filter({ hasText: /Navigate|Naviguer/i })
    .click();
  await expect(page.locator('.navigation-bar')).toBeVisible();
}

// Helper to start free-hand drawing
async function startFreeHandDrawing(page: Page) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.getByText('Free Hand', { exact: true }).click();
  await page
    .locator('button')
    .filter({ hasText: /Start Drawing|Commencer/i })
    .click();
  await expect(page.locator('.navigation-bar')).toBeVisible();
}

test.describe('Navigation Bar', () => {
  test.describe('Navigation Mode', () => {
    test('replaces the toolbar with compass, arrow and ESC instructions and an exit button', async ({
      page,
    }) => {
      await navigateCircle(page);

      const navBar = page.locator('.navigation-bar');
      await expect(navBar.locator('text=🧭')).toBeVisible();
      await expect(navBar.locator('text=← →')).toBeVisible();
      await expect(navBar.locator('text=ESC')).toBeVisible();
      await expect(page.locator('.navigation-exit-btn')).toHaveText('Exit Navigation');
      // Top bar draw buttons are hidden while navigating
      await expect(page.getByTestId('draw-circle-btn')).not.toBeVisible();
    });

    test('Escape exits navigation and brings the toolbar back', async ({ page }) => {
      await navigateCircle(page);

      await page.keyboard.press('Escape');

      await expect(page.locator('.navigation-bar')).not.toBeVisible();
      await expect(page.getByTestId('draw-circle-btn')).toBeVisible();
    });

    test('should exit navigation when clicking exit button', async ({ page }) => {
      await navigateCircle(page);

      await page.locator('.navigation-exit-btn').click();

      await expect(page.locator('.navigation-bar')).not.toBeVisible();
    });

    test('arrow keys move along the circle without leaving navigation', async ({ page }) => {
      await navigateCircle(page);

      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowLeft');

      await expect(page.locator('.navigation-bar')).toBeVisible();
    });
  });

  test.describe('Free-Hand Drawing Mode', () => {
    test('shows pencil, start, ALT, CTRL and ESC instructions and a cancel button', async ({
      page,
      blankProject,
    }) => {
      await startFreeHandDrawing(page);

      const navBar = page.locator('.navigation-bar');
      await expect(navBar.locator('text=✏️')).toBeVisible();
      await expect(navBar).toContainText('Click to set start point');
      await expect(navBar.locator('text=ALT')).toBeVisible();
      await expect(navBar.locator('text=CTRL')).toBeVisible();
      await expect(navBar.locator('text=ESC')).toBeVisible();
      await expect(page.locator('.navigation-exit-btn')).toHaveText('Cancel Drawing');
    });

    test('should exit drawing mode when clicking cancel button', async ({ page, blankProject }) => {
      await startFreeHandDrawing(page);

      await page.locator('.navigation-exit-btn').click();

      await expect(page.locator('.navigation-bar')).not.toBeVisible();
    });
  });
});
