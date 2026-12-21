import type { ResolvedSchoolLocation } from '../domain/school';

interface LocationApiResponse {
  ok: boolean;
  location?: ResolvedSchoolLocation;
  message?: string;
}

async function postLocationRequest<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const result = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) {
    throw new Error(result.message || 'The location service could not complete the request.');
  }
  return result;
}

export async function resolveGhanaPostGpsAddress(address: string): Promise<ResolvedSchoolLocation> {
  const result = await postLocationRequest<LocationApiResponse>('/api/location/resolve', { address });
  if (!result.ok || !result.location) {
    throw new Error(result.message || 'This GhanaPostGPS address could not be resolved.');
  }
  return result.location;
}

export async function reverseResolveGhanaPostGps(
  latitude: number,
  longitude: number,
): Promise<ResolvedSchoolLocation> {
  const result = await postLocationRequest<LocationApiResponse>('/api/location/reverse', {
    latitude,
    longitude,
  });
  if (!result.ok || !result.location) {
    throw new Error(result.message || 'A GhanaPostGPS address could not be found for this pin.');
  }
  return result.location;
}
