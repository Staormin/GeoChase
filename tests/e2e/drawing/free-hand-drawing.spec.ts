import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function openFreeHandModal(page: Page) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.locator('.construction-menu').getByText('Free Hand', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('the free-hand dialog lists optional fields and saved points, and closes with Cancel or Escape', async ({
  page,
  blankProject,
}) => {
  let dialog = await openFreeHandModal(page);
  await expect(dialog.locator('.v-card-title')).toHaveText('Free Hand Line');
  await expect(dialog.locator('.v-alert')).toContainText('Click to finish, Escape to cancel');
  await expect(dialog.getByRole('textbox', { name: 'Line Name (optional)' })).toBeVisible();
  const azimuth = dialog.locator('input[type="number"]');
  await expect(azimuth).toHaveAttribute('min', '0');
  await expect(azimuth).toHaveAttribute('max', '360');

  // The start point list offers the fixture's three points.
  await dialog.locator('.v-select').first().locator('.v-select__menu-icon').click();
  await expect(page.locator('.v-select__content .v-list-item')).toHaveCount(3);
  await page.locator('.v-select__content .v-list-item').first().click();
  await expect(page.locator('.v-select__content')).not.toBeVisible();

  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  dialog = await openFreeHandModal(page);
  await dialog.getByRole('textbox', { name: 'Line Name (optional)' }).press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.navigation-bar')).not.toBeVisible();
});

test('starts drawing freely, or from a chosen point along a set azimuth', async ({
  page,
  blankProject,
}) => {
  let dialog = await openFreeHandModal(page);
  await dialog.getByRole('button', { name: 'Start Drawing', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const instructions = page.locator('.navigation-bar');
  await expect(instructions).toContainText('Click to set start point');
  await expect(instructions).toContainText('to lock azimuth');
  await instructions.getByRole('button', { name: 'Cancel Drawing', exact: true }).click();
  await expect(instructions).not.toBeVisible();

  dialog = await openFreeHandModal(page);
  await dialog.getByRole('textbox', { name: 'Line Name (optional)' }).fill('My Custom Line');
  await dialog.locator('.v-select').first().locator('.v-select__menu-icon').click();
  await page.locator('.v-select__content .v-list-item').filter({ hasText: 'Paris' }).click();
  await dialog.locator('input[type="number"]').fill('45');
  await dialog.getByRole('button', { name: 'Start Drawing', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  // A start point skips the first click; a set azimuth leaves nothing to lock.
  await expect(instructions).toContainText('Move to set endpoint');
  await expect(instructions).not.toContainText('to lock azimuth');
});
