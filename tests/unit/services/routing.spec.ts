import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLayersJSON } from '@/domain/layers';
import { changeProjectProjection } from '@/services/projectProjection';
import { calculateRoute, decodePolyline6, isRouteData } from '@/services/routing';

const route = {
  coordinates: [
    [2, 48],
    [2.1, 48.2],
    [2.3, 48.1],
  ],
  distance: 30_000,
  duration: 3600,
  profile: 'pedestrian',
  optimization: 'shortest',
};
afterEach(() => vi.unstubAllGlobals());
describe('IGN routing', () => {
  it('requests WGS84 longitude first and explicit units, preserves road geometry', async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        geometry: { type: 'LineString', coordinates: route.coordinates },
        distance: route.distance,
        duration: route.duration,
      })
    );
    vi.stubGlobal('fetch', fetch);
    expect(
      await calculateRoute(
        { lat: 48, lon: 2 },
        { lat: 48.1, lon: 2.3 },
        'pedestrian',
        'shortest',
        new AbortController().signal
      )
    ).toEqual(route);
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.searchParams.get('resource')).toBe('bdtopo-valhalla');
    expect(url.searchParams.has('intermediates')).toBe(false);
    expect(url.searchParams.get('start')).toBe('2,48');
    expect(url.searchParams.get('distanceUnit')).toBe('meter');
    expect(url.searchParams.get('timeUnit')).toBe('second');
  });
  it('rejects malformed geometry and invalid metrics', () => {
    expect(isRouteData({ ...route, coordinates: [[2, 48]] })).toBe(false);
    expect(
      isRouteData({
        ...route,
        coordinates: [
          [Number.NaN, 48],
          [2, 48],
        ],
      })
    ).toBe(false);
    expect(isRouteData({ ...route, duration: -1 })).toBe(false);
  });
  it('preserves the road path through JSON import and projection changes', () => {
    const layers = parseLayersJSON(
      JSON.stringify({
        routes: [
          {
            id: 'r',
            name: 'Route',
            intermediates: [{ lat: 48.2, lon: 2.1 }],

            start: { lat: 48, lon: 2 },
            end: { lat: 48.1, lon: 2.3 },
            ...route,
          },
        ],
      })
    );
    expect(
      changeProjectProjection(layers, 'mercator', 'geodesic').routes?.[0]?.coordinates
    ).toEqual(route.coordinates);
    expect(
      changeProjectProjection(layers, 'mercator', 'geodesic').routes?.[0]?.intermediates
    ).toEqual([{ lat: 48.2, lon: 2.1 }]);
    expect(() =>
      parseLayersJSON(
        JSON.stringify({
          routes: [{ ...layers.routes?.[0], intermediates: [{ lat: 100, lon: 2 }] }],
        })
      )
    ).toThrow();
    expect(() =>
      parseLayersJSON(JSON.stringify({ routes: [{ ...layers.routes?.[0], intermediates: 'bad' }] }))
    ).toThrow();
    expect(() =>
      parseLayersJSON(
        JSON.stringify({
          routes: [{ ...layers.routes?.[0], coordinates: [] }],
        })
      )
    ).toThrow();
  });
});

it('encodes intermediate points in their requested order with pipe separators', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      geometry: { type: 'LineString', coordinates: route.coordinates },
      distance: route.distance,
      duration: route.duration,
    })
  );
  vi.stubGlobal('fetch', fetch);
  await calculateRoute(
    { lat: 48, lon: 2 },
    { lat: 48.1, lon: 2.3 },
    'pedestrian',
    'shortest',
    new AbortController().signal,
    [
      { lat: 48.2, lon: 2.1 },
      { lat: 48.3, lon: 2.2 },
    ]
  );
  const params = new URL(fetch.mock.calls[0]![0]).searchParams;
  expect(params.get('intermediates')).toBe('2.1,48.2|2.2,48.3');
});

describe('worldwide routing', () => {
  const legs = ['w{idcBgiooXgiBw_W', '_fmdcB_jgpX_|Boh\\'];
  const trip = { summary: { length: 2.5, time: 1800 }, legs: legs.map((shape) => ({ shape })) };
  const valhalla = () => vi.fn().mockResolvedValue(Response.json({ trip }));

  it('decodes Valhalla polylines at six decimals into longitude-first pairs', () => {
    expect(decodePolyline6('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI')).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]);
    expect(() => decodePolyline6('_izlhA~')).toThrow();
  });

  it('asks Valhalla for every stop in order and joins the legs without repeating a stop', async () => {
    const fetch = valhalla();
    vi.stubGlobal('fetch', fetch);
    const result = await calculateRoute(
      { lat: 52.5163, lon: 13.3777 },
      { lat: 52.52, lon: 13.405 },
      'car',
      'fastest',
      new AbortController().signal,
      [{ lat: 52.518, lon: 13.39 }],
      'world'
    );
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://valhalla1.openstreetmap.de/route');
    expect(JSON.parse(init.body)).toMatchObject({
      locations: [
        { lat: 52.5163, lon: 13.3777 },
        { lat: 52.518, lon: 13.39 },
        { lat: 52.52, lon: 13.405 },
      ],
      costing: 'auto',
      costing_options: { auto: { shortest: false } },
      units: 'kilometers',
    });
    expect(result).toEqual({
      coordinates: [
        [13.3777, 52.5163],
        [13.39, 52.518],
        [13.405, 52.52],
      ],
      distance: 2500,
      duration: 1800,
      profile: 'car',
      optimization: 'fastest',
    });
  });

  it('walks the shortest path on request and reports failures like the IGN service', async () => {
    const fetch = valhalla();
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    const args = [
      { lat: 52.5163, lon: 13.3777 },
      { lat: 52.52, lon: 13.405 },
    ] as const;
    await calculateRoute(...args, 'pedestrian', 'shortest', signal, [], 'world');
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({
      costing: 'pedestrian',
      costing_options: { pedestrian: { shortest: true } },
    });
    fetch.mockResolvedValueOnce(new Response('', { status: 429 }));
    await expect(
      calculateRoute(...args, 'pedestrian', 'shortest', signal, [], 'world')
    ).rejects.toThrow('rateLimit');
    fetch.mockResolvedValueOnce(Response.json({ error: 'too far' }, { status: 400 }));
    await expect(
      calculateRoute(...args, 'pedestrian', 'shortest', signal, [], 'world')
    ).rejects.toThrow('failed');
    fetch.mockResolvedValueOnce(
      Response.json({ trip: { summary: {}, legs: [{ shape: legs[0] }] } })
    );
    await expect(
      calculateRoute(...args, 'pedestrian', 'shortest', signal, [], 'world')
    ).rejects.toThrow('failed');
  });
});
