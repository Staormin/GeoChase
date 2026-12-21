import { expect, test } from '../fixtures';

test.describe('Tutorial Modal', () => {
  test('opens on Getting Started, lists every tab with its icon and shows each section', async ({
    page,
    blankProject,
  }) => {
    await page.getByRole('button', { name: 'Welcome to GeoChase', exact: true }).click();

    await expect(page.locator('.v-dialog')).toBeVisible();
    await expect(
      page.locator('.v-card-title').filter({ hasText: /Welcome|GeoChase/i })
    ).toBeVisible();

    // Getting Started is shown by default
    await expect(page.locator('.v-tab').filter({ hasText: /Getting Started/i })).toBeVisible();
    await expect(
      page
        .locator('.tutorial-section')
        .filter({ hasText: /Welcome|GeoChase/i })
        .first()
    ).toBeVisible();

    const tabs = [
      /Getting Started/i,
      /Drawing/i,
      /Search/i,
      /Navigation/i,
      /Layers/i,
      /Notes/i,
      /Points/i,
      /Projects/i,
      /PDF/i,
      /Tips/i,
    ];
    for (const tabPattern of tabs) {
      await expect(page.locator('.v-tab').filter({ hasText: tabPattern })).toBeVisible();
    }
    for (const icon of [
      'mdi-rocket',
      'mdi-pencil',
      'mdi-magnify',
      'mdi-navigation',
      'mdi-layers',
      'mdi-note-text',
      'mdi-map-marker',
      'mdi-folder',
      'mdi-file-pdf-box',
      'mdi-lightbulb',
    ]) {
      await expect(page.locator(`.v-tabs .${icon}`)).toBeVisible();
    }

    // Selecting a tab selects it and shows its section
    for (const tabPattern of [/Drawing/i, /Search/i, /Navigation/i]) {
      await page.locator('.v-tab').filter({ hasText: tabPattern }).click();
      await expect(page.locator('.v-tab--selected').filter({ hasText: tabPattern })).toBeVisible();
      await expect(page.locator('.v-window-item--active')).toBeVisible();
    }
    for (const [tabPattern, heading] of [
      [/Layers/i, /Layers/i],
      [/Notes/i, /Notes/i],
      [/Points/i, /Points/i],
      [/Projects/i, /Projects/i],
      [/PDF/i, /PDF/i],
      [/Tips/i, /Tips|Tricks/i],
    ]) {
      await page.locator('.v-tab').filter({ hasText: tabPattern }).click();
      await expect(page.locator('.tutorial-section h3').filter({ hasText: heading })).toBeVisible();
    }
    // Tips & Tricks include the keyboard shortcuts
    await expect(
      page.locator('.tutorial-step h4').filter({ hasText: /Keyboard|Shortcuts/i })
    ).toBeVisible();
  });

  test('should close tutorial modal with close button', async ({ page, blankProject }) => {
    await page.getByRole('button', { name: 'Welcome to GeoChase', exact: true }).click();
    await expect(page.locator('.v-dialog')).toBeVisible();

    await page
      .locator('button')
      .filter({ hasText: /Close|Fermer/i })
      .click();

    await expect(page.locator('.v-dialog')).not.toBeVisible();
  });

  test('should close tutorial modal with escape key', async ({ page, blankProject }) => {
    await page.getByRole('button', { name: 'Welcome to GeoChase', exact: true }).click();
    await expect(page.locator('.v-dialog')).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(page.locator('.v-dialog')).not.toBeVisible();
  });
});
