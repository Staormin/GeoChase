import type { Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test as base, expect as baseExpect } from '@playwright/test';

/**
 * Project data structure for localStorage
 */
interface ProjectData {
  id: string;
  name: string;
  data: {
    circles: any[];
    lineSegments: any[];
    points: any[];
    polygons: any[];
    notes: any[];
  };
  viewData?: {
    topPanelOpen: boolean;
    sidePanelOpen: boolean;
    mapView?: {
      lat: number;
      lon: number;
      zoom: number;
    };
  };
  createdAt: number;
  updatedAt: number;
}

/**
 * Extended test fixtures with project setup utilities
 */
interface ProjectFixtures {
  /**
   * Starts with completely clean localStorage (no projects)
   */
  cleanState: void;

  /**
   * Starts with a blank project already created and loaded
   */
  blankProject: ProjectData;

  /**
   * Utility function to create a project with custom data
   */
  createProject: (project: Partial<ProjectData>) => Promise<ProjectData>;

  /**
   * Blocks every basemap tile, for every test. The IGN map preloads all zoom levels:
   * hundreds of real tiles per test would be downloaded and drawn for nothing. Chromium
   * blocks them itself: a page.route() would make Playwright relay every request of the page,
   * scripts and styles included, through the test process.
   */
  noTiles: void;

  /**
   * Playwright checks a pending action, wait or assertion again after 20, 50, 100 and 100 ms,
   * then only every 500 ms: whatever appears after 270 ms, such as the app once booted on a busy
   * machine, waits up to half a second more. This makes it check every 100 ms instead.
   */
  quickRetries: void;

  /**
   * 'routable' refuses tiles through page.route() instead, so that a test can intercept them
   * with its own page.route(): test.use({ tiles: 'routable' }).
   */
  tiles: 'blocked' | 'routable';

  /**
   * Plays every CSS transition, CSS animation and Web Animation instantly, for every test.
   * Vuetify animates each menu, dialog and ripple: Playwright waits for an element to stop
   * moving before clicking it, and a menu round trip takes 2.5 times longer with animations.
   * The browser also asks for reduced motion, which makes the app's map flights instant:
   * fitting a project's drawings on load would otherwise redraw the map for 1.5 s.
   */
  instantAnimations: void;

  /**
   * 'real' keeps the app's animations and map flights, for tests about them:
   * test.use({ animations: 'real' }).
   */
  animations: 'instant' | 'real';
}

const TILE_URL = /data\.geopf\.fr\/private\/wmts|tile\.openstreetmap\.org\/|mt\d\.google\.com\/vt/;
const TILE_PATTERNS = [
  '*://data.geopf.fr/private/wmts*',
  '*://tile.openstreetmap.org/*',
  '*://mt*.google.com/vt*',
];

/**
 * Default blank project template
 */
function createBlankProject(overrides: Partial<ProjectData> = {}): ProjectData {
  const now = Date.now();
  return {
    id: overrides.id || 'test-project-' + now,
    name: overrides.name || 'Test Project',
    data: overrides.data || {
      circles: [],
      lineSegments: [],
      points: [],
      polygons: [],
      notes: [],
    },
    viewData: overrides.viewData,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
  };
}

/**
 * The project blankProject opens: Paris (point-1), London (point-2) and Berlin (point-3).
 * Overrides replace whole fields, including ones this file does not declare (projection…).
 */
export function fixtureProject<T extends object = object>(
  overrides: Partial<ProjectData> & T = {} as T
): ProjectData & T {
  const createdAt = Date.now();
  const project = createBlankProject({
    data: {
      circles: [],
      lineSegments: [],
      points: [
        { id: 'point-1', name: 'Paris', coordinates: { lat: 48.8566, lon: 2.3522 }, createdAt },
        { id: 'point-2', name: 'London', coordinates: { lat: 51.5074, lon: -0.1278 }, createdAt },
        { id: 'point-3', name: 'Berlin', coordinates: { lat: 52.52, lon: 13.405 }, createdAt },
      ],
      polygons: [],
      notes: [],
    },
  });
  return { ...project, ...overrides } as ProjectData & T;
}

interface OpenAppOptions<P extends { id: string }> {
  /** Stored projects, the fixture project by default. The first one opens. */
  projects?: P[];
  /** Opens another stored project than the first one. */
  activeProjectId?: string;
  /** Other localStorage entries, such as settings; they can replace the English language. */
  storage?: Record<string, string>;
  /** A PDF, base64-encoded, attached to the open project as if it had been uploaded. */
  pdf?: { data: string; name?: string };
}

/**
 * Stores projects (and settings or a PDF) before the app first loads, then opens it: one boot,
 * where blankProject followed by a seeding reload costs two. A test using it takes neither
 * blankProject nor cleanState. Later reloads find what the app has saved since.
 */
export async function openApp<P extends { id: string }>(
  page: Page,
  options: OpenAppOptions<P> = {}
): Promise<void> {
  const projects: Array<{ id: string }> = options.projects ?? [fixtureProject()];
  await page.addInitScript(
    ({ projects, activeProjectId, storage, pdf }) => {
      if (sessionStorage.getItem('__open_app__')) return;
      sessionStorage.setItem('__open_app__', '1');
      localStorage.setItem('gpxCircle_language', 'en');
      localStorage.setItem('geochase_projects', JSON.stringify(projects));
      if (activeProjectId) localStorage.setItem('geochase_activeProjectId', activeProjectId);
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
      if (!pdf) return;
      // IndexedDB serves requests in order: the app's read, issued later, finds this record.
      const request = indexedDB.open('geochase_pdf_storage', 1);
      request.addEventListener('upgradeneeded', () =>
        request.result.createObjectStore('pdfs', { keyPath: 'projectId' })
      );
      request.addEventListener('success', () => {
        const database = request.result;
        const transaction = database.transaction('pdfs', 'readwrite');
        transaction.objectStore('pdfs').put({
          projectId: activeProjectId,
          data: `data:application/pdf;base64,${pdf.data}`,
          name: pdf.name ?? 'test.pdf',
          updatedAt: Date.now(),
        });
        transaction.addEventListener('complete', () => database.close());
      });
    },
    {
      projects,
      activeProjectId: options.activeProjectId ?? projects[0]?.id,
      storage: options.storage ?? {},
      pdf: options.pdf,
    }
  );
  await page.goto('/');
  await page.waitForSelector('#map', { state: 'visible' });
}

/**
 * Extended Playwright test with custom fixtures for project management
 */
export const test = base.extend<ProjectFixtures>({
  animations: ['instant', { option: true }],

  reducedMotion: async ({ animations }, use) => {
    await use(animations === 'instant' ? 'reduce' : 'no-preference');
  },

  instantAnimations: [
    async ({ animations, context }, use) => {
      if (animations === 'instant')
        await context.addInitScript(() => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(
            '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }'
          );
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (keyframes, options) {
            const instant = typeof options === 'object' ? { ...options, delay: 0, duration: 0 } : 0;
            // eslint-disable-next-line unicorn/no-this-outside-of-class
            return animate.call(this, keyframes, instant);
          };
        });
      await use();
    },
    { auto: true },
  ],

  quickRetries: [
    async ({ page }, use) => {
      // The test process runs Playwright's server too, whose frames retry with this method.
      // Should a release rename these internals, waits keep Playwright's own pace.
      const server = (page as any)._connection?.toImpl?.(page);
      const frame = Object.getPrototypeOf(server?.mainFrame?.() ?? {});
      if (frame.retryWithProgressAndBackoff && frame.retryWithProgressAndTimeouts) {
        frame.retryWithProgressAndBackoff = function (progress: { timeout?: number }, action: any) {
          // Playwright drops the delays longer than a fifth of the timeout: kept as is.
          const delays = [20, 50, 100];
          while (progress.timeout && delays.length > 0 && delays.at(-1)! > progress.timeout / 5)
            delays.pop();
          // eslint-disable-next-line unicorn/no-this-outside-of-class
          return this.retryWithProgressAndTimeouts(progress, delays, action);
        };
      }
      await use();
    },
    { auto: true },
  ],

  tiles: ['blocked', { option: true }],

  noTiles: [
    async ({ page, tiles }, use) => {
      if (tiles === 'blocked') {
        const client = await page.context().newCDPSession(page);
        // URL blocking only applies while the Network domain is enabled.
        await client.send('Network.enable');
        await client.send('Network.setBlockedURLs', { urls: TILE_PATTERNS });
      } else await page.route(TILE_URL, (route) => route.abort());
      await use();
    },
    { auto: true },
  ],

  /**
   * Clean state fixture - completely clears localStorage
   * Use this when you want to test from a completely empty state
   */
  cleanState: async ({ page }, use, testInfo) => {
    // Use sessionStorage flag to only init on first load (not reloads)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__fixture_init__')) {
        sessionStorage.setItem('__fixture_init__', '1');
        localStorage.clear();
        localStorage.setItem('gpxCircle_language', 'en');
      }
    });

    await page.goto('/');
    await page.waitForSelector('#map', { state: 'visible' });

    await use();

    await collectCoverage(page, testInfo.title);
  },

  /**
   * Blank project fixture - sets up a fresh empty project with some pre-defined points
   * Use this when you want to test features that require a project to exist
   */
  blankProject: async ({ page }, use, testInfo) => {
    const project = fixtureProject();

    // Use sessionStorage flag to only init on first load (not reloads)
    await page.addInitScript(
      (data) => {
        if (!sessionStorage.getItem('__fixture_init__')) {
          sessionStorage.setItem('__fixture_init__', '1');
          localStorage.setItem('geochase_projects', JSON.stringify([data.project]));
          localStorage.setItem('geochase_activeProjectId', data.project.id);
          localStorage.setItem('gpxCircle_language', 'en');
        }
      },
      { project }
    );

    await page.goto('/');
    await page.waitForSelector('#map', { state: 'visible' });

    await use(project);

    await collectCoverage(page, testInfo.title);
  },

  /**
   * Create project utility - helper to create projects with custom data
   */
  createProject: async ({ page }, use) => {
    const createProjectFn = async (
      projectData: Partial<ProjectData> = {}
    ): Promise<ProjectData> => {
      const project = createBlankProject(projectData);

      // Get existing projects or create empty array
      const existingProjects = await page.evaluate(() => {
        const stored = localStorage.getItem('geochase_projects');
        return stored ? JSON.parse(stored) : [];
      });

      // Add new project
      existingProjects.push(project);

      // Save to localStorage
      await page.evaluate((projects) => {
        localStorage.setItem('geochase_projects', JSON.stringify(projects));
      }, existingProjects);

      return project;
    };

    await use(createProjectFn);
  },
});

/**
 * Playwright's expect, with expect.poll() retrying every 50 ms instead of backing off
 * to one try per second: the conditions polled here settle within a few frames.
 */
export const expect = baseExpect.configure({});
const poll = expect.poll;
expect.poll = (actual, messageOrOptions) =>
  poll(
    actual,
    typeof messageOrOptions === 'string'
      ? { message: messageOrOptions, intervals: [50] }
      : { intervals: [50], ...messageOrOptions }
  );

/**
 * Coverage collection helper
 */
async function collectCoverage(page: Page, testName: string): Promise<void> {
  if (process.env.VITE_COVERAGE !== 'true') return;

  const coverage = await page.evaluate(() => {
    return (window as any).__coverage__;
  });

  if (coverage) {
    const coverageDir = path.join(process.cwd(), '.nyc_output');
    if (!fs.existsSync(coverageDir)) {
      fs.mkdirSync(coverageDir, { recursive: true });
    }

    const timestamp = Date.now();
    const sanitizedName = testName.replace(/[^a-z0-9]/gi, '_');
    const filename = `coverage-${sanitizedName}-${timestamp}.json`;
    fs.writeFileSync(path.join(coverageDir, filename), JSON.stringify(coverage));
  }
}

/**
 * Test with automatic coverage collection (for tests not using fixtures)
 */
export const testWithCoverage = base.extend({
  page: async ({ page }, use, testInfo) => {
    await use(page);
    await collectCoverage(page, testInfo.title);
  },
});
