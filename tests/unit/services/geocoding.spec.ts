import type * as GeocodingModule from '@/services/geocoding';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Geocoding = typeof GeocodingModule;
let reverseGeocode: Geocoding['reverseGeocode'];
let searchPlaces: Geocoding['searchPlaces'];
let SearchUnavailableError: Geocoding['SearchUnavailableError'];

function feature(properties: Record<string, unknown>, coordinates = [13.38, 52.51]) {
  return {
    type: 'Feature',
    properties,
    geometry: { type: 'Point', coordinates },
  };
}

describe('region geocoding', () => {
  let fetch: ReturnType<typeof vi.fn>;
  beforeEach(async () => {
    fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    document.documentElement.lang = 'fr';
    // A fresh module: whether Photon is down, and Nominatim's cache, start over.
    vi.resetModules();
    ({ reverseGeocode, searchPlaces, SearchUnavailableError } =
      await import('@/services/geocoding'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.lang = 'en';
  });

  it('keeps France projects on the IGN completion service', async () => {
    fetch.mockResolvedValue(
      Response.json({ results: [{ fulltext: 'Paris', x: 2.35, y: 48.85, kind: 'municipality' }] })
    );
    expect(await searchPlaces('Paris', 'france', { limit: 3 })).toEqual([
      expect.objectContaining({ main: 'Paris', coordinates: { lat: 48.85, lon: 2.35 } }),
    ]);
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe('https://data.geopf.fr/geocodage/completion');
    expect(url.searchParams.get('limit')).toBe('3');
  });

  it('searches Photon worldwide in the interface language, near the map view', async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [
          feature({
            name: 'Brandenburger Tor',
            housenumber: '1',
            street: 'Pariser Platz',
            postcode: '10117',
            city: 'Berlin',
            state: 'Berlin',
            country: 'Allemagne',
            osm_value: 'attraction',
          }),
          feature(
            { name: 'Fontainebleau', county: 'Seine-et-Marne', country: 'France' },
            [2.7, 48.4]
          ),
          feature({ name: 'No position' }, []),
          feature({ osm_value: 'unnamed' }),
        ],
      })
    );
    const results = await searchPlaces('Brandenburger Tor', 'world', {
      limit: 4,
      near: { lat: 52.1234567, lon: 13.4 },
    });
    expect(results).toEqual([
      {
        main: 'Brandenburger Tor',
        secondary: '1 Pariser Platz, 10117 Berlin, Allemagne',
        coordinates: { lat: 52.51, lon: 13.38 },
        type: 'attraction',
      },
      {
        main: 'Fontainebleau',
        secondary: 'Seine-et-Marne, France',
        coordinates: { lat: 48.4, lon: 2.7 },
        type: undefined,
      },
    ]);
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Brandenburger Tor',
      limit: '4',
      lang: 'fr',
      lat: '52.12346',
      lon: '13.40000',
    });
  });

  it('drops one typed word at a time when a name in OpenStreetMap leaves it out', async () => {
    const church = feature({ name: 'Iglesia de Jesús María', city: 'La Habana' }, [-82.36, 23.13]);
    const other = feature({ name: 'Iglesia Evangelica Jesus', city: 'Guayaquil' }, [-79.9, -2.2]);
    fetch.mockImplementation(async (url: string) => {
      const q = new URL(url).searchParams.get('q');
      if (q === 'iglesia Jesus, maria y jose') return Response.json({ features: [other] });
      if (q === 'iglesia jesus maria') return Response.json({ features: [other, church] });
      return Response.json({ features: [] });
    });
    const results = await searchPlaces('iglesia Jesus, maria y jose', 'world', {
      near: { lat: 23.13, lon: -82.36 },
    });
    expect(results.map((place) => place.main)).toEqual([
      'Iglesia de Jesús María',
      'Iglesia Evangelica Jesus',
    ]);
    // The first variant found a name with all but one word: no further request.
    const queries = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('q'));
    expect(queries).toEqual(['iglesia Jesus, maria y jose', 'iglesia jesus maria']);
    expect(new URL(fetch.mock.calls[1]![0]).searchParams.get('lat')).toBe('23.13000');
  });

  it('tries the next variant when one fails, and never relaxes short or complete searches', async () => {
    fetch
      .mockResolvedValueOnce(Response.json({ features: [] }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ features: [feature({ name: 'Rue Victor Hugo', city: 'Lyon' })] })
      );
    expect((await searchPlaces('rue victor hugo lyon', 'world')).map((p) => p.main)).toEqual([
      'Rue Victor Hugo',
    ]);
    expect(fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('q'))).toEqual([
      'rue victor hugo lyon',
      'rue victor hugo',
      'rue victor lyon',
    ]);
    fetch.mockClear();
    fetch.mockResolvedValue(Response.json({ features: [] }));
    await searchPlaces('Tour Eiffel', 'world');
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockClear();
    const full = Array.from({ length: 8 }, (_, i) => feature({ name: `Place ${i}` }));
    fetch.mockResolvedValue(Response.json({ features: full }));
    await searchPlaces('one two three four', 'world');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to English names for languages Photon does not offer', async () => {
    document.documentElement.lang = 'es';
    fetch.mockResolvedValue(Response.json({ features: [] }));
    await searchPlaces('Madrid', 'world');
    expect(new URL(fetch.mock.calls[0]![0]).searchParams.get('lang')).toBe('en');
  });

  it('reports a failed worldwide search like the IGN one', async () => {
    fetch.mockResolvedValue(new Response('', { status: 400 }));
    await expect(searchPlaces('x', 'world')).rejects.toThrow('Failed to search address');
    expect(await searchPlaces('  ', 'world')).toEqual([]);
    // A rejected request is not an outage: Nominatim is not asked.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('searches Nominatim when Photon does not answer, and skips Photon for a while', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fetch.mockImplementation((url: string) =>
      url.startsWith('https://photon.komoot.io')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(
            Response.json([
              {
                lat: '23.1367',
                lon: '-82.3586',
                name: 'Iglesia del Santo Ángel Custodio',
                type: 'place_of_worship',
                address: { road: 'Calle Compostela', city: 'La Habana', country: 'Cuba' },
              },
              { lat: 'x', lon: '1', name: 'No position' },
            ])
          )
    );
    const results = await searchPlaces('iglesia angel habana', 'world', {
      limit: 3,
      near: { lat: 23.1, lon: -82.4 },
    });
    expect(results).toEqual([
      {
        main: 'Iglesia del Santo Ángel Custodio',
        secondary: 'Calle Compostela, La Habana, Cuba',
        coordinates: { lat: 23.1367, lon: -82.3586 },
        type: 'place_of_worship',
      },
    ]);
    const url = new URL(fetch.mock.calls.at(-1)![0]);
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(url.searchParams.get('accept-language')).toBe('fr');
    expect(url.searchParams.get('viewbox')).toBe('-82.90000,23.60000,-81.90000,22.60000');
    expect(url.searchParams.get('bounded')).toBe('0');

    fetch.mockClear();
    vi.advanceTimersByTime(60_000);
    await searchPlaces('iglesia angel habana', 'world', { limit: 3 }).catch(() => {});
    expect(fetch.mock.calls.every(([called]) => called.startsWith('https://nominatim'))).toBe(true);
    vi.advanceTimersByTime(5 * 60_000);
    fetch.mockClear();
    await searchPlaces('habana', 'world').catch(() => {});
    expect(fetch.mock.calls[0]![0]).toContain('https://photon.komoot.io/api/');
    vi.useRealTimers();
  });

  it('asks for Enter instead of searching Nominatim as the user types', async () => {
    fetch.mockResolvedValue(new Response('', { status: 502 }));
    await expect(searchPlaces('habana', 'world', { typing: true })).rejects.toBeInstanceOf(
      SearchUnavailableError
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toContain('https://photon.komoot.io/api/');
  });

  it('relaxes Nominatim searches like Photon ones', async () => {
    vi.useFakeTimers();
    fetch.mockImplementation((url: string) => {
      if (url.startsWith('https://photon.komoot.io'))
        return Promise.reject(new TypeError('Failed to fetch'));
      const query = new URL(url).searchParams.get('q');
      return Promise.resolve(
        Response.json(
          query === 'iglesia jesus maria habana'
            ? [{ lat: '23.127', lon: '-82.359', name: 'Iglesia de Jesús María', address: {} }]
            : []
        )
      );
    });
    const search = searchPlaces('Iglesia Jesús, María y José Habana', 'world');
    await vi.advanceTimersByTimeAsync(5000);
    expect((await search).map((place) => place.main)).toEqual(['Iglesia de Jesús María']);
    vi.useRealTimers();
  });

  it('spaces Nominatim requests a second apart and reuses its answers', async () => {
    vi.useFakeTimers();
    fetch.mockImplementation((url: string) =>
      url.startsWith('https://photon.komoot.io')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(Response.json([]))
    );
    await searchPlaces('first', 'world');
    const second = searchPlaces('second', 'world');
    await vi.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(500);
    await second;
    expect(fetch).toHaveBeenCalledTimes(3);
    await searchPlaces('first', 'world');
    expect(fetch).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it('names a worldwide position from its nearest OpenStreetMap address', async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [
          feature({
            name: 'Via Trento',
            street: 'Via Trento',
            postcode: '38016',
            city: 'Mezzolombardo',
          }),
        ],
      })
    );
    expect(await reverseGeocode(46.2, 11.1, 'world')).toEqual({
      address: 'Via Trento, 38016, Mezzolombardo',
      city: 'Mezzolombardo',
    });
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/reverse');
    expect(url.searchParams.get('lat')).toBe('46.2');
    expect(url.searchParams.get('lon')).toBe('11.1');
  });

  it('returns no address at sea or when the service rejects the request', async () => {
    fetch.mockResolvedValueOnce(Response.json({ features: [] }));
    expect(await reverseGeocode(40, -30, 'world')).toEqual({ address: null });
    fetch.mockResolvedValueOnce(new Response('', { status: 400 }));
    expect(await reverseGeocode(40, -30, 'world')).toEqual({
      address: null,
      error: 'API error: 400',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('names a position through Nominatim when Photon is down', async () => {
    fetch.mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(
      Response.json({
        name: '',
        address: { house_number: '4', road: 'Calle Obispo', postcode: '10100', city: 'La Habana' },
      })
    );
    expect(await reverseGeocode(23.14, -82.35, 'world')).toEqual({
      address: '4 Calle Obispo, 10100, La Habana',
      city: 'La Habana',
    });
    const url = new URL(fetch.mock.calls[1]![0]);
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/reverse');
    expect(url.searchParams.get('zoom')).toBe('18');
  });

  it('returns no address when both services fail or Nominatim finds nothing', async () => {
    vi.useFakeTimers();
    fetch
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ error: 'Unable to geocode' }))
      .mockRejectedValueOnce(new Error('offline'));
    expect(await reverseGeocode(40, -30, 'world')).toEqual({ address: null });
    const second = reverseGeocode(41, -30, 'world');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await second).toEqual({ address: null, error: 'offline' });
    vi.useRealTimers();
  });

  it('keeps France projects on IGN reverse geocoding', async () => {
    fetch.mockResolvedValue(
      Response.json({ features: [{ properties: { name: '1 Rue de Rivoli', city: 'Paris' } }] })
    );
    expect((await reverseGeocode(48.85, 2.35, 'france')).city).toBe('Paris');
    expect(fetch.mock.calls[0]![0]).toContain('https://data.geopf.fr/geocodage/reverse');
  });
});
