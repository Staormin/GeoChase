import { expect, test } from '../fixtures';

test.describe('Language Settings', () => {
  test('language dialog lists both languages, marks English and moves the check to French', async ({
    page,
    blankProject,
  }) => {
    await page.getByRole('button', { name: /^(More|Plus)$/ }).click();
    await page.getByText(/^(Language|Langue)$/).click();

    await expect(page.locator('.v-dialog')).toBeVisible();
    await expect(
      page.locator('.v-card-title').filter({ hasText: /Language|Langue/i })
    ).toBeVisible();

    // English is selected (fixture setting); the confirm button is enabled from the start
    const englishCard = page.locator('.language-card').filter({ hasText: /English/i });
    const frenchCard = page.locator('.language-card').filter({ hasText: /Français/i });
    await expect(englishCard).toBeVisible();
    await expect(frenchCard).toBeVisible();
    await expect(englishCard).toHaveClass(/selected/);
    await expect(englishCard.locator('.mdi-check-circle')).toBeVisible();
    await expect(frenchCard.locator('.mdi-check-circle')).not.toBeVisible();
    await expect(page.locator('button').filter({ hasText: /Confirm/i })).not.toBeDisabled();

    await frenchCard.click();
    await expect(frenchCard.locator('.mdi-check-circle')).toBeVisible();
    await expect(englishCard.locator('.mdi-check-circle')).not.toBeVisible();

    // The close button (X icon in the title bar) dismisses the dialog
    await page.locator('.v-dialog .v-card-title button').click();
    await expect(page.locator('.v-dialog')).not.toBeVisible();
  });

  test('switches to French with a toast, keeps it after a reload and switches back to English', async ({
    page,
    blankProject,
  }) => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByText('Language', { exact: true }).click();
    await page
      .locator('.language-card')
      .filter({ hasText: /Français/i })
      .click();
    await page
      .locator('button')
      .filter({ hasText: /Confirm/i })
      .click();

    await expect(page.locator('.v-snackbar')).toBeVisible();
    // The application title remains visible after switching languages.
    await expect(page.getByTestId('topbar').getByText('GeoChase', { exact: true })).toBeVisible();
    await page.locator('[data-testid="save-menu-btn"]').click();
    await expect(
      page
        .locator('.v-list-item')
        .filter({ hasText: /Nouveau projet/i })
        .first()
    ).toBeVisible();

    // The choice survives a reload: the menus are still in French.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.getByRole('button', { name: 'Plus', exact: true }).click();
    await page.getByText('Langue', { exact: true }).click();
    await page
      .locator('.language-card')
      .filter({ hasText: /English/i })
      .click();
    await page
      .locator('button')
      .filter({ hasText: /Confirmer/i })
      .click();

    await page.locator('[data-testid="save-menu-btn"]').click();
    await expect(
      page
        .locator('.v-list-item')
        .filter({ hasText: /New Project/i })
        .first()
    ).toBeVisible();
  });
});
