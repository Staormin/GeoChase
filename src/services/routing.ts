import type { ProjectRegion, RouteData } from '@/types/project';
import { isRecord } from '@/utils/guards';

export function isRouteData(value: unknown): value is RouteData {
  return (
    isRecord(value) &&
    Array.isArray(value.coordinates) &&
    value.coordinates.length >= 2 &&
    value.coordinates.every(
      (point: unknown) =>
        Array.isArray(point) &&
        point.length === 2 &&
        typeof point[0] === 'number' &&
        Number.isFinite(point[0]) &&
        Math.abs(point[0]) <= 180 &&
        typeof point[1] === 'number' &&
        Number.isFinite(point[1]) &&
        Math.abs(point[1]) <= 90
    ) &&
    typeof value.distance === 'number' &&
    Number.isFinite(value.distance) &&
    value.distance >= 0 &&
    typeof value.duration === 'number' &&
    Number.isFinite(value.duration) &&
    value.duration >= 0 &&
    (value.profile === 'pedestrian' || value.profile === 'car') &&
    (value.optimization === 'shortest' || value.optimization === 'fastest')
  );
}

type LatLon = { lat: number; lon: number };

/** Direct browser request: no key, proxy or application backend. */
export async function calculateRoute(
  start: LatLon,
  end: LatLon,
  profile: RouteData['profile'],
  optimization: RouteData['optimization'],
  signal: AbortSignal,
  intermediates: LatLon[] = [],
  region: ProjectRegion = 'france'
): Promise<RouteData> {
  return region === 'world'
    ? calculateWorldRoute([start, ...intermediates, end], profile, optimization, signal)
    : calculateFranceRoute(start, end, profile, optimization, signal, intermediates);
}

/** IGN Géoplateforme, from the BD TOPO road network: France only. */
async function calculateFranceRoute(
  start: LatLon,
  end: LatLon,
  profile: RouteData['profile'],
  optimization: RouteData['optimization'],
  signal: AbortSignal,
  intermediates: LatLon[]
): Promise<RouteData> {
  const params = new URLSearchParams({
    resource: 'bdtopo-valhalla',
    start: `${start.lon},${start.lat}`,
    end: `${end.lon},${end.lat}`,
    profile,
    optimization,
    geometryFormat: 'geojson',
    crs: 'EPSG:4326',
    distanceUnit: 'meter',
    timeUnit: 'second',
    getSteps: 'false',
  });
  if (intermediates.length > 0) {
    params.set(
      'intermediates',
      intermediates.map((point) => `${point.lon},${point.lat}`).join('|')
    );
  }
  const response = await fetch(`https://data.geopf.fr/navigation/itineraire?${params}`, { signal });
  if (!response.ok) throw new Error(response.status === 429 ? 'rateLimit' : 'failed');
  const data: unknown = await response.json();
  if (!isRecord(data) || !isRecord(data.geometry) || data.geometry.type !== 'LineString') {
    throw new Error('failed');
  }
  const route = {
    coordinates: data.geometry.coordinates,
    distance: data.distance,
    duration: data.duration,
    profile,
    optimization,
  };
  if (!isRouteData(route)) throw new Error('failed');
  return route;
}

/** Valhalla's encoded polyline, at its precision of 6 decimals, as [lon, lat] pairs. */
export function decodePolyline6(encoded: string): Array<[number, number]> {
  const coordinates: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) throw new Error('failed');
      byte = encoded.codePointAt(index++)! - 63;
      result += (byte & 0x1f) * 2 ** shift;
      shift += 5;
    } while (byte >= 0x20);
    return result % 2 === 1 ? -(result + 1) / 2 : result / 2;
  };
  while (index < encoded.length) {
    lat += next();
    lon += next();
    coordinates.push([lon / 1e6, lat / 1e6]);
  }
  return coordinates;
}

/** OpenStreetMap roads worldwide, through the FOSSGIS Valhalla server used by openstreetmap.org. */
async function calculateWorldRoute(
  locations: LatLon[],
  profile: RouteData['profile'],
  optimization: RouteData['optimization'],
  signal: AbortSignal
): Promise<RouteData> {
  const costing = profile === 'car' ? 'auto' : 'pedestrian';
  const response = await fetch('https://valhalla1.openstreetmap.de/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locations: locations.map(({ lat, lon }) => ({ lat, lon })),
      costing,
      costing_options: { [costing]: { shortest: optimization === 'shortest' } },
      directions_type: 'none',
      units: 'kilometers',
    }),
    signal,
    credentials: 'omit',
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'rateLimit' : 'failed');
  const data: unknown = await response.json();
  const trip = isRecord(data) && isRecord(data.trip) ? data.trip : null;
  if (!trip || !isRecord(trip.summary) || !Array.isArray(trip.legs)) throw new Error('failed');
  const coordinates: Array<[number, number]> = [];
  for (const leg of trip.legs) {
    if (!isRecord(leg) || typeof leg.shape !== 'string') throw new Error('failed');
    // Each leg starts where the previous one ended.
    coordinates.push(...decodePolyline6(leg.shape).slice(coordinates.length > 0 ? 1 : 0));
  }
  const { length, time } = trip.summary;
  const route = {
    coordinates,
    distance: typeof length === 'number' ? length * 1000 : Number.NaN,
    duration: time,
    profile,
    optimization,
  };
  if (!isRouteData(route)) throw new Error('failed');
  return route;
}

export function routeBounds(route: RouteData): [[number, number], [number, number]] {
  const bounds: [[number, number], [number, number]] = [
    [90, 180],
    [-90, -180],
  ];
  for (const [lon, lat] of route.coordinates) {
    bounds[0][0] = Math.min(bounds[0][0], lat);
    bounds[0][1] = Math.min(bounds[0][1], lon);
    bounds[1][0] = Math.max(bounds[1][0], lat);
    bounds[1][1] = Math.max(bounds[1][1], lon);
  }
  return bounds;
}
