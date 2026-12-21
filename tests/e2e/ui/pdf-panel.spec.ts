import type { Page } from '@playwright/test';
import { expect, openApp, test } from '../fixtures';

// Create a simple test PDF as base64 (minimal valid PDF - 1 page)
const SIMPLE_PDF_BASE64 =
  'JVBERi0xLjQKMSAwIG9iago8PAovVHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFIKPj4KZW5kb2JqCjIgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFszIDAgUl0KL0NvdW50IDEKL01lZGlhQm94IFswIDAgNjEyIDc5Ml0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL1BhZ2UKL1BhcmVudCAyIDAgUgovUmVzb3VyY2VzIDw8Pj4KL0NvbnRlbnRzIDQgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9MZW5ndGggMAo+PgpzdHJlYW0KZW5kc3RyZWFtCmVuZG9iagp4cmVmCjAgNQowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTQ4IDAwMDAwIG4gCjAwMDAwMDAyNDcgMDAwMDAgbiAKdHJhaWxlcgo8PAovU2l6ZSA1Ci9Sb290IDEgMCBSCj4+CnN0YXJ0eHJlZgoyOTYKJSVFT0YK';

// Create a 3-page test PDF as base64
const MULTI_PAGE_PDF_BASE64 =
  'JVBERi0xLjQKMSAwIG9iago8PAovVHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFIKPj4KZW5kb2JqCjIgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFszIDAgUiA1IDAgUiA3IDAgUl0KL0NvdW50IDMKL01lZGlhQm94IFswIDAgNjEyIDc5Ml0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL1BhZ2UKL1BhcmVudCAyIDAgUgovUmVzb3VyY2VzIDw8Pj4KL0NvbnRlbnRzIDQgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9MZW5ndGggMAo+PgpzdHJlYW0KZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9QYXJlbnQgMiAwIFIKL1Jlc291cmNlcyA8PD4+Ci9Db250ZW50cyA2IDAgUgo+PgplbmRvYmoKNiAwIG9iago8PAovTGVuZ3RoIDAKPj4Kc3RyZWFtCmVuZHN0cmVhbQplbmRvYmoKNyAwIG9iago8PAovVHlwZSAvUGFnZQovUGFyZW50IDIgMCBSCi9SZXNvdXJjZXMgPDw+PgovQ29udGVudHMgOCAwIFIKPj4KZW5kb2JqCjggMCBvYmoKPDwKL0xlbmd0aCAwCj4+CnN0cmVhbQplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA5CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxNTYgMDAwMDAgbiAKMDAwMDAwMDI1NSAwMDAwMCBuIAowMDAwMDAwMzA0IDAwMDAwIG4gCjAwMDAwMDA0MDMgMDAwMDAgbiAKMDAwMDAwMDQ1MiAwMDAwMCBuIAowMDAwMDAwNTUxIDAwMDAwIG4gCnRyYWlsZXIKPDwKL1NpemUgOQovUm9vdCAxIDAgUgo+PgpzdGFydHhyZWYKNjAwCiUlRU9GCg==';

/** Opens the app with a PDF already attached to the project, then opens the PDF panel. */
async function openPdfPanel(page: Page, data: string, name?: string) {
  await openApp(page, { pdf: { data, name } });
  // The panel exists, closed, once the PDF has been read back from IndexedDB.
  await expect(page.getByTestId('pdf-panel')).toBeAttached();
  await page.getByTestId('pdf-btn').click();
  await expect(page.getByTestId('pdf-panel')).toBeVisible();
}

test.describe('PDF Panel', () => {
  test('labels the PDF button visibly and accessibly', async ({ page, blankProject }) => {
    const pdfBtn = page.getByTestId('pdf-btn');
    await expect(pdfBtn).toBeVisible();
    await expect(pdfBtn).toHaveText('PDF');
    await expect(pdfBtn).toHaveAccessibleName('PDF Document');
  });

  test('the PDF button opens and closes the panel', async ({ page }) => {
    await openPdfPanel(page, SIMPLE_PDF_BASE64);

    await page.getByTestId('pdf-btn').click();
    await expect(page.locator('[data-testid="pdf-panel"]:not([inert])')).not.toBeVisible();
  });

  test('the resize handle shows a resize cursor and widens the panel when dragged', async ({
    page,
  }) => {
    await openPdfPanel(page, SIMPLE_PDF_BASE64);
    const panel = page.getByTestId('pdf-panel');
    const resizeHandle = page.locator('.pdf-panel-resize-handle');
    await expect(resizeHandle).toBeVisible();
    await expect(resizeHandle).toHaveCSS('cursor', 'ew-resize');

    const width = () => panel.evaluate((el) => el.clientWidth);
    const initialWidth = await width();

    // Drag resize handle to the left (increase width)
    const handleBox = (await resizeHandle.boundingBox())!;
    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox.x - 100, handleBox.y + handleBox.height / 2);
    await page.mouse.up();

    await expect.poll(width).toBeGreaterThan(initialWidth);
  });

  test('should delete PDF when delete button clicked in toolbar', async ({ page }) => {
    await openPdfPanel(page, SIMPLE_PDF_BASE64);

    await page
      .getByTestId('pdf-panel')
      .locator('button')
      .filter({ has: page.locator('.mdi-delete') })
      .click();

    await expect(page.getByTestId('pdf-panel')).not.toBeVisible();
    await expect(page.getByText(/deleted|supprimé/i)).toBeVisible();
  });

  test.describe('PDF Go To Page', () => {
    test('should navigate to entered page number', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Click on the page number to show input
      await page.getByText('1 / 3').click();

      const pageInput = page.locator('[data-testid="pdf-panel"] input[type="number"]');
      await pageInput.fill('3');
      await pageInput.press('Enter');

      await expect(page.getByText('3 / 3')).toBeVisible();
    });

    test('Escape cancels the page input', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Clicking the page number shows the input
      await page.getByText('1 / 3').click();
      const pageInput = page.locator('[data-testid="pdf-panel"] input[type="number"]');
      await expect(pageInput).toBeVisible();

      await pageInput.press('Escape');

      // Input should be hidden, page number text should be back
      await expect(pageInput).not.toBeVisible();
      await expect(page.getByText('1 / 3')).toBeVisible();
    });
  });

  test.describe('PDF Toolbar Buttons', () => {
    test('fit-to-page, rotate and download buttons show their tooltips', async ({ page }) => {
      await openPdfPanel(page, SIMPLE_PDF_BASE64);

      for (const [icon, tooltip] of [
        ['mdi-fit-to-screen-outline', /fit to page|ajuster à la page/i],
        ['mdi-rotate-right', /rotate clockwise|rotation horaire/i],
        ['mdi-download', /download pdf|télécharger/i],
      ] as const) {
        const button = page.locator(`[data-testid="pdf-panel"] button .${icon}`);
        await expect(button).toBeVisible();
        await button.hover();
        await expect(page.getByText(tooltip)).toBeVisible();
      }
    });

    test('should rotate PDF when clicking rotate button', async ({ page }) => {
      await openPdfPanel(page, SIMPLE_PDF_BASE64);

      const canvas = page.locator('[data-testid="pdf-panel"] canvas').first();
      const ratio = async () => {
        const box = await canvas.boundingBox();
        return box ? box.width / box.height : 0;
      };
      // The 612 × 792 page renders in portrait...
      await expect.poll(ratio).toBeCloseTo(612 / 792, 1);

      await page
        .locator('[data-testid="pdf-panel"] button')
        .filter({ has: page.locator('.mdi-rotate-right') })
        .click();

      // ...and in landscape once turned by 90°.
      await expect.poll(ratio).toBeCloseTo(792 / 612, 1);
    });
  });

  test.describe('PDF Thumbnails', () => {
    test('should navigate to page when clicking thumbnail', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Should start on page 1
      await expect(page.getByText('1 / 3')).toBeVisible();

      // Open thumbnails
      await page
        .locator('[data-testid="pdf-panel"] button')
        .filter({ has: page.locator('.mdi-view-grid-outline') })
        .click();

      // Click on the third thumbnail (page 3)
      const thumbnails = page.locator('[data-testid="pdf-panel"] .bg-surface-light canvas');
      await thumbnails.nth(2).click();

      // Should now be on page 3
      await expect(page.getByText('3 / 3')).toBeVisible();
    });

    test('the thumbnails toggle shows one thumbnail per page, then hides them', async ({
      page,
    }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Open thumbnails (outline icon while closed)
      await page
        .locator('[data-testid="pdf-panel"] button')
        .filter({ has: page.locator('.mdi-view-grid-outline') })
        .click();

      const thumbnailCanvases = page.locator('[data-testid="pdf-panel"] .bg-surface-light canvas');
      await expect(thumbnailCanvases).toHaveCount(3);

      // Click toggle again (now has filled icon)
      await page
        .locator('[data-testid="pdf-panel"] button')
        .filter({ has: page.locator('.mdi-view-grid') })
        .click();

      await expect(thumbnailCanvases).toHaveCount(0);
    });
  });

  test.describe('PDF Wheel Navigation', () => {
    test('should go to next page when scrolling down on the page', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Should start on page 1
      await expect(page.getByText('1 / 3')).toBeVisible();

      // Get the PDF canvas and scroll down on it
      const pdfCanvas = page.locator('[data-testid="pdf-panel"] canvas').first();
      await pdfCanvas.scrollIntoViewIfNeeded();

      // Scroll down (positive deltaY)
      await pdfCanvas.dispatchEvent('wheel', { deltaY: 100 });

      // Should now be on page 2
      await expect(page.getByText('2 / 3')).toBeVisible();
    });

    test('should go to previous page when scrolling up on the page', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');
      await expect(page.getByText('1 / 3')).toBeVisible();

      // Go to page 2 first using scroll down
      const pdfCanvas = page.locator('[data-testid="pdf-panel"] canvas').first();
      await pdfCanvas.dispatchEvent('wheel', { deltaY: 100 });

      // Should be on page 2
      await expect(page.getByText('2 / 3')).toBeVisible();
      // The viewer ignores the wheel for 300 ms after each page change.
      await page.waitForTimeout(350);

      // Scroll up (negative deltaY)
      await pdfCanvas.dispatchEvent('wheel', { deltaY: -100 });

      // Should now be back on page 1
      await expect(page.getByText('1 / 3')).toBeVisible();
    });

    test('should not go below page 1 when scrolling up on first page', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');

      // Should start on page 1
      await expect(page.getByText('1 / 3')).toBeVisible();

      // Try to scroll up
      const pdfCanvas = page.locator('[data-testid="pdf-panel"] canvas').first();
      await pdfCanvas.dispatchEvent('wheel', { deltaY: -100 });
      await page.waitForTimeout(400);

      // Should still be on page 1
      await expect(page.getByText('1 / 3')).toBeVisible();
    });

    test('should not go beyond last page when scrolling down on last page', async ({ page }) => {
      await openPdfPanel(page, MULTI_PAGE_PDF_BASE64, 'multi-page.pdf');
      await expect(page.getByText('1 / 3')).toBeVisible();

      // Navigate to page 3 (last page) - scroll down twice
      const pdfCanvas = page.locator('[data-testid="pdf-panel"] canvas').first();
      await pdfCanvas.dispatchEvent('wheel', { deltaY: 100 });
      // The viewer ignores the wheel for 300 ms after each page change.
      await page.waitForTimeout(400);
      await pdfCanvas.dispatchEvent('wheel', { deltaY: 100 });
      await page.waitForTimeout(400);

      // Should be on page 3
      await expect(page.getByText('3 / 3')).toBeVisible();

      // Try to scroll down again
      await pdfCanvas.dispatchEvent('wheel', { deltaY: 100 });
      await page.waitForTimeout(400);

      // Should still be on page 3
      await expect(page.getByText('3 / 3')).toBeVisible();
    });
  });
});
