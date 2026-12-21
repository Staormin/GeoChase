import type { ProjectData } from '../../../src/types/project';
import { fromLonLat } from 'ol/proj.js';
import { expect, test } from '../fixtures';
import { seedIntersectionProject } from '../helpers/intersection';

// Uses map pixels and the public UI only, without reading the map through Vue's internals.
for (const projection of ['mercator', 'geodesic'] as const) {
  test(`${projection}: edits and persists an endpoint on the deployed app`, async ({ page }) => {
    await seedIntersectionProject(page, projection, 'parallel');
    const box = (await page.locator('#map').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const resolution = 40_075_016.68557849 / (256 * 2 ** 6);
    const targetY = y - (fromLonLat([2, 48])[1]! - fromLonLat([2, 47])[1]!) / resolution;
    const map = page.locator('#map');
    await page.mouse.move(x + 8, y);
    await expect(map).toHaveCSS('cursor', 'pointer');
    await page.mouse.click(x + 8, y);
    await expect(page.getByTestId('intersection-edit-status')).toBeVisible();
    await page.mouse.move(x + 40, targetY + 3);
    await expect(page.getByTestId('intersection-snap-status')).toHaveText('Snapped to Snap target');
    await page.mouse.click(x + 40, targetY + 3);
    await expect(page.getByTestId('intersection-edit-status')).not.toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const project: ProjectData = JSON.parse(localStorage.getItem('geochase_projects')!)[0];
          return project.data.lineSegments[0]!.endpoint?.lat;
        })
      )
      .toBeCloseTo(48, 5);
    await page.reload();
    // Restoring the saved history replaces the layers, which would end an edit started before.
    await expect(page.getByTestId('undo-btn')).toBeEnabled();
    await page.mouse.move(x, targetY);
    await expect(map).toHaveCSS('cursor', 'pointer');
    await page.mouse.click(x, targetY);
    await expect(page.getByTestId('intersection-edit-status')).toContainText(
      'km beyond the intersection'
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('intersection-edit-status')).not.toBeVisible();
  });
}
