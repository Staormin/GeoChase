import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

/**
 * E2E tests for notes management functionality
 * Tests: creation, editing, deletion, cancellation and validation
 */

async function createNote(page: Page, title: string, content: string) {
  await page.getByTestId('create-note-btn').evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId('note-title-input')).toBeVisible();
  await page.getByTestId('note-title-input').locator('input').fill(title);
  await page.getByTestId('note-content-input').locator('textarea').fill(content);
  await page.getByTestId('submit-note-btn').evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('text=Note created').first()).toBeVisible();
}

async function openNoteEditor(page: Page, title: string) {
  const noteItem = page.locator('.layer-item').filter({ hasText: title });
  await noteItem.getByTestId('note-context-menu-btn').click();
  await page.locator('text=Edit').click();
  await expect(page.getByTestId('note-title-input')).toBeVisible();
}

test.describe('Notes Management', () => {
  test('should not create a note without a title', async ({ page, blankProject }) => {
    // Click create note button
    await page.getByTestId('create-note-btn').evaluate((el) => (el as HTMLElement).click());

    // Wait for modal to appear
    await expect(page.getByTestId('note-title-input')).toBeVisible();

    // Try to submit without title
    await page.getByTestId('note-content-input').locator('textarea').fill('Content without title');
    await page.getByTestId('submit-note-btn').evaluate((el) => (el as HTMLElement).click());

    // Verify error toast
    await expect(page.locator('text=This field is required').first()).toBeVisible();
  });

  test('should create multiple notes', async ({ page, blankProject }) => {
    const noteTitles = ['Note 1', 'Note 2', 'Note 3'];
    const dialog = page.getByRole('dialog');

    for (const title of noteTitles) {
      await page.getByTestId('create-note-btn').click();
      await expect(dialog).toBeVisible();
      const titleInput = page.getByTestId('note-title-input').locator('input');
      await titleInput.fill(title);
      await expect(titleInput).toHaveValue(title);
      await page.getByTestId('note-content-input').locator('textarea').fill(`Content for ${title}`);
      await page.getByTestId('submit-note-btn').click();

      await expect(dialog).not.toBeVisible();
      await expect(page.locator('.layer-item-name').filter({ hasText: title })).toBeVisible();
    }

    // Verify all notes appear in the panel
    for (const title of noteTitles) {
      await expect(page.locator(`text=${title}`)).toBeVisible();
    }
  });

  test('should trim a new note, then edit it in a Save mode with a delete button', async ({
    page,
    blankProject,
  }) => {
    // Create mode offers "Add"; title and content are saved trimmed.
    await page.getByTestId('create-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.getByTestId('note-title-input')).toBeVisible();
    await expect(page.getByTestId('submit-note-btn')).toContainText('Add');
    await page.getByTestId('note-title-input').locator('input').fill('  Original Title  ');
    await page.getByTestId('note-content-input').locator('textarea').fill('  Original content  ');
    await page.getByTestId('submit-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.locator('text=Note created').first()).toBeVisible();

    // Edit mode shows the trimmed values, "Save" and a delete button.
    await openNoteEditor(page, 'Original Title');
    await expect(page.getByTestId('note-title-input').locator('input')).toHaveValue(
      'Original Title'
    );
    await expect(page.getByTestId('note-content-input').locator('textarea')).toHaveValue(
      'Original content'
    );
    await expect(page.getByTestId('submit-note-btn')).toContainText('Save');
    await expect(page.getByTestId('delete-note-btn')).toBeVisible();

    // Update the note
    await page.getByTestId('note-title-input').locator('input').fill('Updated Title');
    await page.getByTestId('note-content-input').locator('textarea').fill('Updated content');
    await page.getByTestId('submit-note-btn').evaluate((el) => (el as HTMLElement).click());

    await expect(page.locator('text=Note updated').first()).toBeVisible();
    await expect(page.locator('text=Updated Title')).toBeVisible();
  });

  test('should delete a note only once the confirmation is accepted', async ({
    page,
    blankProject,
  }) => {
    await createNote(page, 'Note to Delete', 'This will be deleted');
    await openNoteEditor(page, 'Note to Delete');

    // A dismissed confirmation keeps the note and its editor.
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByTestId('delete-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.getByTestId('note-title-input')).toBeVisible();
    await expect(page.locator('.layer-item').filter({ hasText: 'Note to Delete' })).toBeVisible();

    // An accepted confirmation deletes it.
    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('Note deleted');
      dialog.accept();
    });
    await page.getByTestId('delete-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.locator('text=Note deleted').first()).toBeVisible();
    await expect(page.locator('text=Note to Delete')).not.toBeVisible();
  });

  test('should cancel note creation without creating it and reset the form', async ({
    page,
    blankProject,
  }) => {
    // Open create note modal
    await page.getByTestId('create-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.getByTestId('note-title-input')).toBeVisible();
    await expect(page.getByTestId('note-link-type-select')).toBeVisible();

    // Fill in data, then cancel
    await page.getByTestId('note-title-input').locator('input').fill('Cancelled Note');
    await page.getByTestId('note-content-input').locator('textarea').fill('Test Content');
    await page.getByTestId('cancel-note-btn').evaluate((el) => (el as HTMLElement).click());

    // The modal closes and no note was created
    await expect(page.getByTestId('note-title-input')).not.toBeVisible();
    await expect(page.locator('text=Cancelled Note')).not.toBeVisible();

    // Reopening shows an empty form
    await page.getByTestId('create-note-btn').evaluate((el) => (el as HTMLElement).click());
    await expect(page.getByTestId('note-title-input')).toBeVisible();
    await expect(page.getByTestId('note-title-input').locator('input')).toHaveValue('');
    await expect(page.getByTestId('note-content-input').locator('textarea')).toHaveValue('');
  });
});
