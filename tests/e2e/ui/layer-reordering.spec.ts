import type { Page } from '@playwright/test';
import { expect, openApp, test } from '../fixtures';

const points = ['Alpha', 'Bravo', 'Charlie'].map((name, index) => ({
  id: name,
  name,
  coordinates: { lat: 48 + index, lon: 2 + index },
  createdAt: 300 - index,
}));

type ReorderProject = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  viewData: { topPanelOpen: boolean; sidePanelOpen: boolean };
  data: {
    elementGroups?: { id: string; name: string; memberOrder?: string[] }[];
    points: ((typeof points)[number] & { groupId?: string })[];
    circles: object[];
    lineSegments: object[];
    polygons: object[];
    notes: object[];
  };
};

/** Opens three points and two elements of every other category, after `edit` changes them. */
async function openReorderProject(page: Page, edit?: (project: ReorderProject) => void) {
  const project: ReorderProject = {
    id: 'reorder',
    name: 'Reordering',
    createdAt: 1,
    updatedAt: 1,
    viewData: { topPanelOpen: true, sidePanelOpen: true },
    data: {
      points: points.map((point) => ({ ...point })),
      circles: ['Circle A', 'Circle B'].map((name, i) => ({
        id: name,
        name,
        center: { lat: 48, lon: 2 },
        radius: 1,
        createdAt: 300 - i,
      })),
      lineSegments: ['Line A', 'Line B'].map((name, i) => ({
        id: name,
        name,
        center: { lat: 45, lon: 2 },
        endpoint: { lat: 46, lon: 3 },
        mode: 'coordinate',
        createdAt: 300 - i,
      })),
      polygons: ['Polygon A', 'Polygon B'].map((name, i) => ({
        id: name,
        name,
        pointIds: points.map((p) => p.id),
        createdAt: 300 - i,
      })),
      notes: ['Note A', 'Note B'].map((title, i) => ({
        id: title,
        title,
        content: '',
        createdAt: 300 - i,
      })),
    },
  };
  edit?.(project);
  await openApp(page, { projects: [project] });
}

/** Puts points into seeded groups, member order included, as the Create group dialog would. */
function groupPoints(
  project: ReorderProject,
  groups: [id: string, name: string, members: string[]][]
) {
  project.data.elementGroups = groups.map(([id, name, members]) => ({
    id,
    name,
    memberOrder: members.map((member) => `point:${member}`),
  }));
  for (const [id, , members] of groups) {
    for (const point of project.data.points) if (members.includes(point.id)) point.groupId = id;
  }
}

test('reorders points at edges, persists order, and creates a line only at the center', async ({
  page,
}) => {
  await openReorderProject(page);
  const row = (name: string) =>
    page
      .locator('.layer-item')
      .filter({ has: page.locator('.layer-item-name', { hasText: new RegExp(`^${name}$`) }) });
  const names = page
    .locator('.layer-items')
    .filter({ has: row('Alpha') })
    .locator('.layer-item-name');
  await row('Charlie').dragTo(row('Bravo'), { targetPosition: { x: 30, y: 16 } });
  await expect(names).toHaveText(['Alpha', 'Charlie', 'Bravo']);
  await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
  const bravoHeight = (await row('Bravo').boundingBox())!.height;
  await row('Alpha').dragTo(row('Bravo'), { targetPosition: { x: 30, y: bravoHeight - 16 } });
  await expect(names).toHaveText(['Charlie', 'Bravo', 'Alpha']);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const project = JSON.parse(localStorage.getItem('geochase_projects') || '[]')[0];
        return project?.data.points.find((p: { id: string }) => p.id === 'Alpha')?.listOrder;
      })
    )
    .toBe(2);
  await page.reload();
  await expect(names).toHaveText(['Charlie', 'Bravo', 'Alpha']);
  await row('Alpha').dragTo(row('Bravo'));
  await expect(page.locator('.layer-item-name', { hasText: 'Alpha → Bravo' })).toHaveCount(1);
  await expect(names).toHaveText(['Charlie', 'Bravo', 'Alpha']);
});

test('reorders circles, lines, polygons and notes', async ({ page }) => {
  await openReorderProject(page);
  for (const category of ['Circle', 'Line', 'Polygon', 'Note']) {
    const row = (suffix: string) =>
      page
        .locator('.layer-item')
        .filter({ has: page.getByText(`${category} ${suffix}`, { exact: true }) });
    await row('B').dragTo(row('A'), { targetPosition: { x: 30, y: 3 } });
    await expect(row('A').locator('..').locator('.layer-item-name')).toHaveText([
      `${category} B`,
      `${category} A`,
    ]);
  }
});

test('dropping outside after hovering a point does not create a line', async ({ page }) => {
  await openReorderProject(page);
  const source = page
    .locator('.layer-item')
    .filter({ has: page.getByText('Alpha', { exact: true }) });
  const target = page
    .locator('.layer-item')
    .filter({ has: page.getByText('Bravo', { exact: true }) });
  await source.scrollIntoViewIfNeeded();
  const box = (await source.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 45, box.y + 30, { steps: 5 });
  await target.hover();
  await target.hover();
  await expect(target).toHaveClass(/drag-over/);
  await page.locator('#map').hover();
  await page.mouse.up();
  await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
});

test('creates a line when dropped on the first line of a wrapped point name', async ({ page }) => {
  const longName = 'Bravo ' + 'long point name '.repeat(14);
  await openReorderProject(page, (project) => {
    project.data.points[1]!.name = longName;
  });
  const source = page
    .locator('.layer-item')
    .filter({ has: page.getByText('Alpha', { exact: true }) });
  const target = page
    .locator('.layer-item')
    .filter({ has: page.getByText(longName, { exact: true }) });
  // Aim inside the first text line, clear of the 20px reorder boundary.
  await source.dragTo(target, { targetPosition: { x: 30, y: 24 } });
  await expect(page.locator('.layer-item-name').filter({ hasText: 'Alpha → Bravo' })).toHaveCount(
    1
  );
});

test('Escape cancels a point link', async ({ page }) => {
  await openReorderProject(page);
  const source = page
    .locator('.layer-item')
    .filter({ has: page.getByText('Alpha', { exact: true }) });
  const target = page
    .locator('.layer-item')
    .filter({ has: page.getByText('Bravo', { exact: true }) });
  await source.scrollIntoViewIfNeeded();
  const box = (await source.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await target.hover();
  await expect(target).toHaveClass(/drag-over/);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(target).not.toHaveClass(/drag-over/);
  await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
});

test('the grabbed element follows the cursor and disappears on release', async ({ page }) => {
  await openReorderProject(page);
  const source = page.locator('[data-layer-id="Alpha"]');
  await source.scrollIntoViewIfNeeded();
  const box = (await source.boundingBox())!;
  const preview = page.getByTestId('layer-drag-preview');
  await page.mouse.move(box.x + 40, box.y + 25);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 65, { steps: 5 });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Alpha');
  await expect(source).toHaveClass(/layer-item-dragging/);
  await expect(source).toHaveCSS('cursor', 'grabbing');
  await expect
    .poll(async () => {
      const bounds = (await preview.boundingBox())!;
      return { x: Math.round(bounds.x - box.x), y: Math.round(bounds.y - box.y) };
    })
    .toEqual({ x: 50, y: 40 });
  // The preview remains attached to the same grab point outside the sidebar.
  await page.mouse.move(1000, 350, { steps: 5 });
  await expect
    .poll(async () => {
      const bounds = (await preview.boundingBox())!;
      return { x: Math.round(bounds.x), y: Math.round(bounds.y) };
    })
    .toEqual({ x: 960, y: 325 });
  await page.mouse.up();
  await expect(preview).toHaveCount(0);
  await expect(source).not.toHaveClass(/layer-item-dragging/);
  await expect(source).toHaveCSS('cursor', 'grab');
});

test('drops in empty space below or above the category move to its ends', async ({ page }) => {
  await openReorderProject(page, ({ data }) => {
    data.circles = [];
    data.lineSegments = [];
    data.polygons = [];
    data.notes = [];
  });
  const names = page.locator('.layer-items .layer-item-name');
  const source = page.locator('[data-layer-id="Alpha"]');
  const last = page.locator('[data-layer-id="Charlie"]');
  const sourceBox = (await source.boundingBox())!;
  const lastBox = (await last.boundingBox())!;
  await page.mouse.move(sourceBox.x + 40, sourceBox.y + 25);
  await page.mouse.down();
  await page.mouse.move(lastBox.x + 40, lastBox.y + lastBox.height + 45, { steps: 8 });
  await expect(last).toHaveClass(/drop-after/);
  await page.mouse.up();
  await expect(names).toHaveText(['Bravo', 'Charlie', 'Alpha']);
  await expect(page.locator('[data-layer-type="lineSegment"]')).toHaveCount(0);

  const movedBox = (await source.boundingBox())!;
  const first = page.locator('[data-layer-id="Bravo"]');
  const firstBox = (await first.boundingBox())!;
  await page.mouse.move(movedBox.x + 40, movedBox.y + 25);
  await page.mouse.down();
  await page.mouse.move(firstBox.x + 40, firstBox.y - 15, { steps: 8 });
  await expect(first).toHaveClass(/drop-before/);
  await page.mouse.up();
  await expect(names).toHaveText(['Alpha', 'Bravo', 'Charlie']);
  await expect(page.locator('[data-layer-type="lineSegment"]')).toHaveCount(0);
});

for (const side of ['left', 'right']) {
  test(`reorders points from the ${side} sidebar margin`, async ({ page }) => {
    await openReorderProject(page);
    const source = page.locator('[data-layer-id="Charlie"]');
    const target = page.locator('[data-layer-id="Bravo"]');
    await source.scrollIntoViewIfNeeded();
    const sourceBox = (await source.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    await page.mouse.move(sourceBox.x + 40, sourceBox.y + sourceBox.height / 2);
    await page.mouse.down();
    const x = side === 'left' ? targetBox.x - 8 : targetBox.x + targetBox.width + 8;
    await page.mouse.move(x, targetBox.y + 16, { steps: 8 });
    await expect(target).toHaveClass(/drop-before/);
    await page.mouse.up();
    await expect(page.locator('[data-layer-type="point"] .layer-item-name')).toHaveText([
      'Alpha',
      'Charlie',
      'Bravo',
    ]);
    await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
  });
}

for (const position of ['before', 'after'] as const) {
  test(`ungroups a point ${position} the chosen row and persists its position`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    const sourceId = position === 'before' ? 'Charlie' : 'Alpha';
    await openReorderProject(page, (project) =>
      groupPoints(project, [['to-sort', 'To sort', [sourceId]]])
    );
    const source = page.locator(`[data-layer-id="${sourceId}"]`);
    const target = page.locator('[data-layer-id="Bravo"]');
    const sourceBox = (await source.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    await page.mouse.move(sourceBox.x + 30, sourceBox.y + 20);
    await page.mouse.down();
    // Exercise both the margin and the row edge without triggering a point link.
    await page.mouse.move(
      position === 'before' ? targetBox.x - 8 : targetBox.x + 30,
      targetBox.y + (position === 'before' ? 3 : targetBox.height - 3),
      { steps: 8 }
    );
    await expect(target).toHaveClass(new RegExp(`drop-${position}`));
    await page.mouse.up();
    const names = page.locator('[data-layer-type="point"]:not([data-group-id]) .layer-item-name');
    const expected =
      position === 'before' ? ['Alpha', 'Charlie', 'Bravo'] : ['Bravo', 'Alpha', 'Charlie'];
    await expect(names).toHaveText(expected);
    await expect(page.locator('.element-group .layer-item')).toHaveCount(0);
    await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
    await page.reload();
    await expect(names).toHaveText(expected);
  });
}

for (const position of ['before', 'after'] as const) {
  test(`moves between groups ${position} a point without creating a line`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await openReorderProject(page, (project) =>
      groupPoints(project, [
        ['source', 'Source', ['Alpha']],
        ['destination', 'Destination', ['Bravo', 'Charlie']],
      ])
    );
    const source = page.locator('[data-layer-id="Alpha"]');
    const target = page.locator('[data-layer-id="Bravo"]');
    const sourceBox = (await source.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    await page.mouse.move(sourceBox.x + 30, sourceBox.y + 20);
    await page.mouse.down();
    // Both targets are in the central zone that previously created a line.
    await page.mouse.move(
      targetBox.x + 30,
      targetBox.y + targetBox.height / 2 + (position === 'before' ? -2 : 2),
      { steps: 8 }
    );
    await expect(target).toHaveClass(new RegExp(`drop-${position}`));
    await expect(target).not.toHaveClass(/drag-over/);
    await page.mouse.up();
    const destination = page.locator('.element-group').filter({ hasText: 'Destination' });
    const expected =
      position === 'before' ? ['Alpha', 'Bravo', 'Charlie'] : ['Bravo', 'Alpha', 'Charlie'];
    await expect(destination.locator('.layer-item-name')).toHaveText(expected);
    await expect(
      page.locator('.element-group').filter({ hasText: 'Source' }).locator('.layer-item')
    ).toHaveCount(0);
    await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
    await page.reload();
    await expect(destination.locator('.layer-item-name')).toHaveText(expected);
    await expect(page.locator('.layer-item-name').filter({ hasText: '→' })).toHaveCount(0);
  });
}
