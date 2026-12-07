/** Road routes between consecutive stops on the trip map.
 *
 * Uses the public OSRM demo server (no key). Only the coordinates of the stops are sent. If a leg can't be routed
 * (a different country across water, the service is down) that leg is drawn as a straight dashed line instead.
 */
export type LatLng = { latitude: number; longitude: number };
export type Leg = { path: LatLng[]; routed: boolean };

const BASE = 'https://router.project-osrm.org/route/v1/driving';
const cache = new Map<string, Leg>();

async function leg(from: LatLng, to: LatLng): Promise<Leg> {
  const key = `${from.latitude},${from.longitude};${to.latitude},${to.longitude}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let result: Leg = { path: [from, to], routed: false };
  try {
    const response = await fetch(
      `${BASE}/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson`,
    );
    const data = await response.json();
    const line: number[][] | undefined = data?.routes?.[0]?.geometry?.coordinates;
    if (data?.code === 'Ok' && line && line.length > 1) {
      result = { path: line.map(([longitude, latitude]) => ({ latitude, longitude })), routed: true };
      cache.set(key, result);
    }
  } catch {
    // keep the straight line
  }
  return result;
}

/** One leg per pair of neighbouring stops, in order. */
export async function routeLegs(stops: LatLng[]): Promise<Leg[]> {
  const pairs = stops.slice(1).map((stop, i) => [stops[i], stop] as const);
  return Promise.all(pairs.map(([a, b]) => leg(a, b)));
}
