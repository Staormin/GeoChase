import { expect, test } from '../fixtures';

test.describe('Project Management', () => {
  test.describe('New Project Modal', () => {
    test('should close modal with escape key', async ({ page, blankProject }) => {
      await page.locator('[data-testid="save-menu-btn"]').click();
      await page.locator('[data-testid="new-project-btn"]').click();

      await page.getByTestId('project-name-input').locator('input').press('Escape');

      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });

    test('should prevent creating a project without a nonblank name', async ({
      page,
      blankProject,
    }) => {
      await page.getByTestId('save-menu-btn').click();
      await page.getByTestId('new-project-btn').click();

      const name = page.getByTestId('project-name-input').locator('input');
      const create = page.getByTestId('create-project-btn');
      // The modal offers only a create button.
      await expect(page.getByTestId('cancel-project-btn')).toHaveCount(0);
      await expect(create).toBeDisabled();
      await name.fill(' '.repeat(3));
      await expect(create).toBeDisabled();

      // Keyboard submission must also reject a blank name.
      await name.press('Enter');
      await expect(page.locator('.v-snackbar').first()).toBeVisible();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(create).toBeDisabled();

      await name.fill('Valid project name');
      await expect(create).toBeEnabled();
    });

    test('should submit with enter key', async ({ page, blankProject }) => {
      await page.locator('[data-testid="save-menu-btn"]').click();
      await page.locator('[data-testid="new-project-btn"]').click();

      await page.locator('[data-testid="project-name-input"] input').fill('Enter Key Project');
      await page.keyboard.press('Enter');

      // Modal should close
      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });
  });

  test.describe('Load Project Modal', () => {
    test('should close modal with close button', async ({ page, blankProject }) => {
      await page.locator('[data-testid="save-menu-btn"]').click();
      await page.locator('[data-testid="load-project-btn"]').click();

      await page.locator('[data-testid="close-load-modal-btn"]').click();

      await expect(page.locator('.v-dialog')).not.toBeVisible();
    });

    test('should list a created project next to the existing one, with load and delete buttons', async ({
      page,
      blankProject,
    }) => {
      // First create a project
      await page.locator('[data-testid="save-menu-btn"]').click();
      await page.locator('[data-testid="new-project-btn"]').click();
      await page.locator('[data-testid="project-name-input"] input').fill('My Named Project');
      await page.locator('[data-testid="create-project-btn"]').click();

      // Modal should close and success toast should appear
      await expect(page.locator('.v-dialog')).not.toBeVisible();
      await expect(page.locator('.v-snackbar').first()).toBeVisible();

      // Open load project modal
      await page.locator('[data-testid="save-menu-btn"]').click();
      await page.locator('[data-testid="load-project-btn"]').click();
      await expect(
        page.locator('.v-card-title').filter({ hasText: /Load Project|Charger/i })
      ).toBeVisible();

      // Should show the new project and the fixture project with its buttons
      const projects = page.getByTestId('projects-list');
      await expect(projects.getByText('My Named Project', { exact: true })).toBeVisible();
      await expect(
        projects.getByRole('button', { name: 'Load Project : Test Project', exact: true })
      ).toBeVisible();
      await expect(
        projects.getByRole('button', { name: 'Delete : Test Project', exact: true })
      ).toBeVisible();
    });
  });

  test.describe('Top Bar Toggle', () => {
    test('should collapse and expand the top bar', async ({ page, blankProject }) => {
      // Collapse
      await page.getByRole('button', { name: 'Collapse top bar', exact: true }).click();

      // Expand
      await page.getByRole('button', { name: 'Expand top bar', exact: true }).click();

      // Should show collapse icon again
      await expect(
        page.getByRole('button', { name: 'Collapse top bar', exact: true })
      ).toBeVisible();
    });
  });
});
