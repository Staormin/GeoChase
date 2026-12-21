import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function openAngleLineModal(page: Page) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.locator('.construction-menu').getByText('Line at Angle', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

// Creating a line at an angle is covered by crossing-point.spec.ts.
test('the Line at Angle form: defaults, limits, a reference line and the endpoint name, Cancel and Escape', async ({
  page,
  blankProject,
}) => {
  let dialog = await openAngleLineModal(page);
  await expect(dialog.locator('.v-card-title')).toHaveText('Line at Angle');
  const add = dialog.getByRole('button', { name: 'Add', exact: true });
  await expect(add).toBeDisabled();
  await expect(dialog.getByRole('textbox', { name: 'Line Name', exact: true })).toBeVisible();

  const angle = dialog.getByRole('spinbutton', { name: 'Angle', exact: true });
  await expect(angle).toHaveValue('90');
  await expect(angle).toHaveAttribute('min', '-360');
  await expect(angle).toHaveAttribute('max', '360');
  await angle.fill('-45');
  await expect(angle).toHaveValue('-45');
  await expect(dialog.getByRole('spinbutton', { name: 'Distance (km)', exact: true })).toHaveValue(
    '1'
  );

  // The fixture's points lie on no line: no reference line to measure the angle from.
  await dialog.locator('.v-select').first().locator('.v-select__menu-icon').click();
  const points = page.getByRole('listbox', { name: 'Start Point', exact: true });
  await expect(points.getByRole('option')).toHaveCount(3);
  await points.getByRole('option', { name: 'Paris', exact: true }).click();
  await expect(dialog.getByText('No line passes through this point.')).toBeVisible();
  await expect(add).toBeDisabled();

  await dialog.getByRole('checkbox', { name: 'Create Endpoint', exact: true }).check();
  await expect(dialog.getByRole('textbox', { name: 'Endpoint Name', exact: true })).toBeVisible();

  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  dialog = await openAngleLineModal(page);
  await dialog.getByRole('textbox', { name: 'Line Name', exact: true }).press('Escape');
  await expect(dialog).not.toBeVisible();
});
