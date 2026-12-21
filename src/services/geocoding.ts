/**
 * Address lookups for a project's region: IGN Géoplateforme in France, Photon
 * (OpenStreetMap, built for search-as-you-type) everywhere else. When Photon is down,
 * Nominatim (OpenStreetMap too) answers explicit searches and reverse lookups.
 */

import type { AddressSearchResult } from './geoportail';
import type { ProjectRegion } from '@/types/project';
import { isRecord } from '@/utils/guards';
import { normalizeName } from '@/utils/names';
import { getReverseGeocodeAddress, type ReverseGeocodeResult } from './address';
import { searchAddress } from './geoportail';

const PHOTON_API = 'https://photon.komoot.io';
const NOMINATIM_API = 'https://nominatim.openstreetmap.org';
/** Once Photon has failed to answer, Nominatim stands in for this long before Photon is retried. */
const PHOTON_RETRY_DELAY = 5 * 60_000;
/** Nominatim's usage policy allows one request per second. */
const NOMINATIM_INTERVAL = 1000;
const NOMINATIM_CACHE_SIZE = 50;
/** Languages Photon names places in; others get English rather than an error. */
const PHOTON_LANGUAGES = new Set(['de', 'en', 'fr']);

interface PhotonProperties {
  name?: string;
  housenumber?: string;
  street?: string;
  postcode?: string;
  locality?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  osm_value?: string;
}

/**
 * Photon is down and the search ran as the user typed: Nominatim's usage policy forbids
 * search-as-you-type, so only an explicit search (pressing Enter) may use it.
 */
export class SearchUnavailableError extends Error {
  constructor() {
    super('Search suggestions are unavailable');
    this.name = 'SearchUnavailableError';
  }
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`API error: ${status}`);
  }
}

let photonDownUntil = 0;

/** No answer at all, a timeout, an overloaded or failing server: not a bad request. */
function isOutage(error: unknown) {
  if (error instanceof HttpError) return error.status >= 500 || error.status === 429;
  return (
    error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown error';
}

function photonLanguage() {
  const lang = document.documentElement.lang.slice(0, 2);
  return PHOTON_LANGUAGES.has(lang) ? lang : 'en';
}

function requestSignal(timeout: number, signal?: AbortSignal) {
  return AbortSignal.any([AbortSignal.timeout(timeout), ...(signal ? [signal] : [])]);
}

/** Keeps only the text properties of a Photon feature, as returned by the API. */
function photonProperties(value: unknown): PhotonProperties | null {
  if (!isRecord(value) || !isRecord(value.properties)) return null;
  const properties: Record<string, string> = {};
  for (const [key, field] of Object.entries(value.properties)) {
    if (typeof field === 'string' && field.trim()) properties[key] = field.trim();
  }
  return properties;
}

function photonCoordinates(value: unknown) {
  if (!isRecord(value) || !isRecord(value.geometry)) return null;
  const coordinates = value.geometry.coordinates;
  if (!Array.isArray(coordinates)) return null;
  const [lon, lat] = coordinates;
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function photonFeatures(data: unknown): unknown[] {
  return isRecord(data) && Array.isArray(data.features) ? data.features : [];
}

const streetOf = (p: PhotonProperties) => [p.housenumber, p.street].filter(Boolean).join(' ');
const townOf = (p: PhotonProperties) => p.city ?? p.locality ?? p.district;

/** "Name" and "street, postcode town, state, country", without repeating the name. */
function photonLabel(p: PhotonProperties): { main: string; secondary?: string } {
  const street = streetOf(p);
  const town = townOf(p);
  const main = p.name || street || town || p.county || p.state || p.country || '';
  const locality = [p.postcode, town].filter(Boolean).join(' ');
  // The county places a town itself; under a town it only lengthens the label.
  const area = town ? undefined : p.county;
  // City-states (Berlin, Hamburg…) are their own state.
  const state = p.state === town ? undefined : p.state;
  const context = [street, locality, area, state, p.country].filter(
    (part, index, parts): part is string => !!part && part !== main && parts.indexOf(part) === index
  );
  return { main, secondary: context.join(', ') || undefined };
}

/** Words a place name may leave out without changing which place is meant. */
const STOP_WORDS = new Set(
  'a au aux d de del des di du e el en et l la las le les lo los of the und y'.split(' ')
);
/** At most this many extra requests when a search finds too little. */
const MAX_RELAXED = 3;

function significantWords(text: string) {
  return normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !STOP_WORDS.has(word));
}

/**
 * Photon only returns places matching every word typed, but names often leave one out
 * ("Iglesia de Jesús, María y José" is "Iglesia de Jesús María" in OpenStreetMap): the
 * query without each of its last words in turn.
 */
function relaxedQueries(query: string) {
  const words = significantWords(query);
  if (words.length < 3) return [];
  return words
    .map((_, index) => words.filter((__, other) => other !== index).join(' '))
    .toReversed()
    .slice(0, MAX_RELAXED);
}

async function photonSearch(
  query: string,
  limit: number,
  signal?: AbortSignal,
  near?: { lat: number; lon: number }
): Promise<AddressSearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit), lang: photonLanguage() });
  // Ranks places close to the map view first, without excluding the others.
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lon)) {
    params.set('lat', near.lat.toFixed(5));
    params.set('lon', near.lon.toFixed(5));
  }
  const response = await fetch(`${PHOTON_API}/api/?${params}`, {
    signal: requestSignal(15_000, signal),
    credentials: 'omit',
  });
  if (!response.ok) throw new HttpError(response.status);
  return photonFeatures(await response.json()).flatMap((feature) => {
    const properties = photonProperties(feature);
    const coordinates = photonCoordinates(feature);
    if (!properties || !coordinates) return [];
    const label = photonLabel(properties);
    if (!label.main) return [];
    return [{ ...label, coordinates, type: properties.osm_value }];
  });
}

/** A search, then its relaxed variants while too little matches, merged without repeats. */
async function relaxedSearch(
  query: string,
  limit: number,
  search: (text: string) => Promise<AddressSearchResult[]>,
  signal?: AbortSignal
): Promise<AddressSearchResult[]> {
  const results = await search(query);
  const relaxed = results.length < limit ? relaxedQueries(query) : [];
  if (relaxed.length === 0) return results;
  // Names sharing the most typed words first; otherwise the order the service gave.
  const typed = new Set(significantWords(query));
  const score = (place: AddressSearchResult) =>
    significantWords(place.main).filter((word) => typed.has(word)).length;
  const seen = new Set<string>();
  const merged: AddressSearchResult[] = [];
  const add = (places: AddressSearchResult[]) => {
    for (const place of places) {
      const { lat, lon } = place.coordinates;
      const key = `${place.main}|${lat.toFixed(5)}|${lon.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(place);
    }
  };
  add(results);
  // One request at a time, stopping at a name missing at most one typed word: the public
  // server throttles bursts, and the first variant usually finds the place.
  for (const text of relaxed) {
    if (merged.some((place) => score(place) >= typed.size - 1)) break;
    try {
      add(await search(text));
    } catch {
      signal?.throwIfAborted();
    }
  }
  return merged
    .map((place, index) => ({ place, index, score: score(place) }))
    .toSorted((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ place }) => place);
}

/** "Name, street, postcode, town" without repeats, and the town on its own. */
function addressOf(properties: PhotonProperties): ReverseGeocodeResult {
  const street = streetOf(properties);
  const town = townOf(properties);
  const parts = [properties.name, street, properties.postcode, town].filter(
    (part, index, all): part is string => !!part && all.indexOf(part) === index
  );
  return parts.length > 0 ? { address: parts.join(', '), city: town } : { address: null };
}

async function reversePhoton(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    limit: '1',
    lang: photonLanguage(),
  });
  const response = await fetch(`${PHOTON_API}/reverse?${params}`, {
    signal: requestSignal(5000, signal),
    credentials: 'omit',
  });
  if (!response.ok) throw new HttpError(response.status);
  const properties = photonProperties(photonFeatures(await response.json())[0]);
  return properties ? addressOf(properties) : { address: null };
}

let nominatimQueue: Promise<unknown> = Promise.resolve();
let lastNominatimRequest = 0;
const nominatimCache = new Map<string, unknown>();

/** One request at a time, a second apart, and each answer cached, as Nominatim asks. */
async function nominatim(path: string, params: URLSearchParams, signal?: AbortSignal) {
  params.set('format', 'jsonv2');
  params.set('addressdetails', '1');
  params.set('accept-language', document.documentElement.lang || 'en');
  const url = `${NOMINATIM_API}/${path}?${params}`;
  if (nominatimCache.has(url)) return nominatimCache.get(url);
  const request = nominatimQueue.then(async () => {
    const wait = lastNominatimRequest + NOMINATIM_INTERVAL - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    signal?.throwIfAborted();
    lastNominatimRequest = Date.now();
    const response = await fetch(url, {
      signal: requestSignal(10_000, signal),
      credentials: 'omit',
    });
    if (!response.ok) throw new HttpError(response.status);
    return response.json() as Promise<unknown>;
  });
  nominatimQueue = request.catch(() => undefined);
  const data = await request;
  if (nominatimCache.size >= NOMINATIM_CACHE_SIZE)
    nominatimCache.delete(nominatimCache.keys().next().value!);
  nominatimCache.set(url, data);
  return data;
}

/** A Nominatim place in Photon's terms, so that both are labelled alike. */
function nominatimProperties(place: Record<string, unknown>): PhotonProperties {
  const address = isRecord(place.address) ? place.address : {};
  const pick = (...values: unknown[]) =>
    values.find((value): value is string => typeof value === 'string' && !!value.trim())?.trim();
  const properties = {
    name: pick(place.name),
    housenumber: pick(address.house_number),
    street: pick(address.road, address.pedestrian, address.square),
    postcode: pick(address.postcode),
    city: pick(address.city, address.town, address.village, address.hamlet, address.municipality),
    district: pick(address.suburb, address.city_district, address.neighbourhood),
    county: pick(address.county),
    state: pick(address.state),
    country: pick(address.country),
    osm_value: pick(place.type),
  };
  return Object.fromEntries(Object.entries(properties).filter(([, value]) => value));
}

async function searchNominatim(
  query: string,
  limit: number,
  signal?: AbortSignal,
  near?: { lat: number; lon: number }
): Promise<AddressSearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  // Prefers places around the map view, without excluding the others.
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lon)) {
    const box = [near.lon - 0.5, near.lat + 0.5, near.lon + 0.5, near.lat - 0.5];
    params.set('viewbox', box.map((value) => value.toFixed(5)).join(','));
    params.set('bounded', '0');
  }
  const places = await nominatim('search', params, signal);
  if (!Array.isArray(places)) return [];
  return places.flatMap((place) => {
    if (!isRecord(place)) return [];
    const lat = Number(place.lat);
    const lon = Number(place.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const properties = nominatimProperties(place);
    const label = photonLabel(properties);
    if (!label.main) return [];
    return [{ ...label, coordinates: { lat, lon }, type: properties.osm_value }];
  });
}

async function reverseNominatim(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), zoom: '18' });
  const place = await nominatim('reverse', params, signal);
  // At sea, Nominatim answers { error: 'Unable to geocode' }.
  return isRecord(place) && !place.error
    ? addressOf(nominatimProperties(place))
    : { address: null };
}

/** Whether Photon is worth asking, or known to be down for a while. */
async function fromPhoton<T>(request: () => Promise<T>, signal?: AbortSignal) {
  if (Date.now() < photonDownUntil) return { down: true as const };
  try {
    return { down: false as const, value: await request() };
  } catch (error) {
    signal?.throwIfAborted();
    if (!isOutage(error)) throw error;
    photonDownUntil = Date.now() + PHOTON_RETRY_DELAY;
    return { down: true as const };
  }
}

async function searchWorld(
  query: string,
  limit: number,
  options: { signal?: AbortSignal; near?: { lat: number; lon: number }; typing?: boolean }
): Promise<AddressSearchResult[]> {
  const { signal, near, typing } = options;
  try {
    const photon = await fromPhoton(
      () => relaxedSearch(query, limit, (text) => photonSearch(text, limit, signal, near), signal),
      signal
    );
    if (!photon.down) return photon.value;
    if (typing) throw new SearchUnavailableError();
    return await relaxedSearch(
      query,
      limit,
      (text) => searchNominatim(text, limit, signal, near),
      signal
    );
  } catch (error) {
    if (error instanceof SearchUnavailableError) throw error;
    signal?.throwIfAborted();
    throw new Error(`Failed to search address: ${errorMessage(error)}`, { cause: error });
  }
}

async function reverseWorld(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  try {
    const photon = await fromPhoton(() => reversePhoton(lat, lon, signal), signal);
    return photon.down ? await reverseNominatim(lat, lon, signal) : photon.value;
  } catch (error) {
    return { address: null, error: errorMessage(error) };
  }
}

/**
 * Places matching a typed address or name, from the project's region's service. `typing`
 * marks a search run as the user types: when Photon is down it then throws
 * SearchUnavailableError instead of falling back on Nominatim.
 */
export function searchPlaces(
  query: string,
  region: ProjectRegion,
  options: {
    limit?: number;
    signal?: AbortSignal;
    near?: { lat: number; lon: number };
    typing?: boolean;
  } = {}
): Promise<AddressSearchResult[]> {
  const { limit = 8, signal } = options;
  if (!query.trim()) return Promise.resolve([]);
  return region === 'world'
    ? searchWorld(query, limit, options)
    : searchAddress(query, limit, signal);
}

/** The nearest address of a position, from the project's region's service. */
export function reverseGeocode(
  lat: number,
  lon: number,
  region: ProjectRegion,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  return region === 'world'
    ? reverseWorld(lat, lon, signal)
    : getReverseGeocodeAddress(lat, lon, signal);
}
