// יומן: ״אם יש 2 מקומות פגישה ביום ב-2 כתובות שונות שיבדוק מול API של גוגל מאפ או משהו את ההגיון של
// הנסיעה״ (the owner, 2/12). Two providers behind one door: Google (Geocoding + Routes, traffic-aware for
// the hour of the drive) when GOOGLE_MAPS_API_KEY is set, otherwise the free OpenStreetMap stack
// (Nominatim for addresses, the public OSRM router for driving time - no traffic). Every answer is cached
// in calendar_travel_cache so an address is looked up once and the free services are not hammered.
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { gapSeconds, legPairs, normalizeAddress, verdictFor, type MeetingRow, type TravelLeg } from "./shared";

export type TravelProvider = "google" | "osm";
const GOOGLE_KEY = (process.env.GOOGLE_MAPS_API_KEY ?? "").trim();
export function travelProvider(): TravelProvider {
  return GOOGLE_KEY ? "google" : "osm";
}

const UA = "opencode-admin-calendar/1.0";
const DAY = 24 * 3600 * 1000;

/** `approx` - only the street was found (the free map has no such house number), so the drive is a guess. */
type Geo = { lat: number; lng: number; label: string; approx?: boolean };
type GeoMiss = { miss: true };
type Route = { seconds: number; meters: number | null; traffic: boolean };

async function cacheGet<T>(key: string): Promise<{ value: T; ageMs: number } | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("calendar_travel_cache").select("value, fetched_at").eq("key", key).maybeSingle();
  if (!data) return null;
  return { value: data.value as T, ageMs: Date.now() - Date.parse(data.fetched_at) };
}
async function cachePut(key: string, value: Record<string, unknown>): Promise<void> {
  const admin = createAdminClient();
  await admin.from("calendar_travel_cache").upsert({ key, value, fetched_at: new Date().toISOString() });
}

// Nominatim's usage policy: one request a second, an identifying User-Agent.
let lastNominatim = 0;
async function politeDelay(): Promise<void> {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
}

async function geocode(address: string): Promise<Geo | null> {
  const key = `geo:${travelProvider()}:${normalizeAddress(address)}`;
  const cached = await cacheGet<Geo | GeoMiss>(key);
  if (cached) {
    if ("miss" in cached.value) {
      if (cached.ageMs < DAY) return null; // a miss is retried after a day - she may have fixed the address
    } else if (cached.ageMs < 180 * DAY) {
      return cached.value;
    }
  }

  let geo: Geo | null = null;
  if (GOOGLE_KEY) {
    const u = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    u.searchParams.set("address", address.trim());
    u.searchParams.set("region", "il");
    u.searchParams.set("language", "he");
    u.searchParams.set("key", GOOGLE_KEY);
    const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    const j = (await res.json()) as {
      status?: string;
      error_message?: string;
      results?: { geometry: { location: { lat: number; lng: number } }; formatted_address: string }[];
    };
    if (j.status && j.status !== "OK" && j.status !== "ZERO_RESULTS") throw new Error(`Google: ${j.status}`);
    const r = j.results?.[0];
    if (r) geo = { lat: r.geometry.location.lat, lng: r.geometry.location.lng, label: r.formatted_address };
  } else {
    geo = await nominatim(address);
  }
  await cachePut(key, geo ?? { miss: true });
  return geo;
}

async function nominatimOnce(query: string): Promise<Geo | null> {
  await politeDelay();
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("q", query);
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("limit", "1");
  u.searchParams.set("countrycodes", "il");
  u.searchParams.set("accept-language", "he");
  const res = await fetch(u, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`המפה החופשית ענתה ${res.status}`);
  const j = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  const r = j[0];
  return r ? { lat: Number(r.lat), lng: Number(r.lon), label: r.display_name } : null;
}

/**
 * Nominatim does not understand a Hebrew address that opens with ״רחוב״ / ״רח'״ (״רחוב יפו 97, ירושלים״
 * finds nothing; ״יפו 97, ירושלים״ finds the building), so: as typed, then without the street-type word,
 * then the street alone - that last one is marked approximate.
 */
async function nominatim(address: string): Promise<Geo | null> {
  const typed = address.trim().replace(/\s+/g, " ");
  const stripped = typed.replace(/^(רחוב|רח'|רח׳|שדרות|שד'|שד׳|דרך|סמטת|סמ'|כיכר)\s+/, "");
  const tried = new Set<string>();
  for (const v of [typed, stripped]) {
    if (tried.has(v)) continue;
    tried.add(v);
    const g = await nominatimOnce(v);
    if (g) return g;
  }
  // ״יפו 97, ירושלים״ → ״יפו, ירושלים״ (house number dropped)
  const streetOnly = stripped.replace(/\s+\d+[א-ת]?(\s*,|$)/, "$1");
  if (streetOnly !== stripped && !tried.has(streetOnly)) {
    const g = await nominatimOnce(streetOnly);
    if (g) return { ...g, approx: true };
  }
  return null;
}

const pt = (g: Geo) => `${g.lat.toFixed(5)},${g.lng.toFixed(5)}`;

async function route(a: Geo, b: Geo, departAt: Date): Promise<Route> {
  if (GOOGLE_KEY) {
    // Routes only predicts traffic for a departure in the future; a past hour falls back to "now".
    const future = departAt.getTime() > Date.now() + 60_000;
    const key = `route:google:${pt(a)}>${pt(b)}@${future ? departAt.toISOString().slice(0, 13) : "now"}`;
    const cached = await cacheGet<Route>(key);
    if (cached && cached.ageMs < 7 * DAY) return cached.value;
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": GOOGLE_KEY,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: a.lat, longitude: a.lng } } },
        destination: { location: { latLng: { latitude: b.lat, longitude: b.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        ...(future ? { departureTime: departAt.toISOString() } : {}),
        languageCode: "he",
        units: "METRIC",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { routes?: { duration?: string; distanceMeters?: number }[]; error?: { message?: string } };
    if (!res.ok) throw new Error(`Google: ${j.error?.message ?? res.status}`);
    const r = j.routes?.[0];
    if (!r?.duration) throw new Error("Google: אין מסלול נסיעה בין הכתובות");
    const out: Route = { seconds: parseInt(r.duration, 10), meters: r.distanceMeters ?? null, traffic: true };
    await cachePut(key, out);
    return out;
  }

  const key = `route:osm:${pt(a)}>${pt(b)}`;
  const cached = await cacheGet<Route>(key);
  if (cached && cached.ageMs < 30 * DAY) return cached.value;
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`המפה החופשית ענתה ${res.status}`);
  const j = (await res.json()) as { code?: string; routes?: { duration: number; distance: number }[] };
  const r = j.routes?.[0];
  if (j.code !== "Ok" || !r) throw new Error("אין מסלול נסיעה בין הכתובות");
  const out: Route = { seconds: Math.round(r.duration), meters: Math.round(r.distance), traffic: false };
  await cachePut(key, out);
  return out;
}

/**
 * The travel legs of these meetings (consecutive same-day pairs at different addresses), each with the
 * driving time from the first one's end and a verdict against the gap. Stops after `budgetMs` and says
 * `more` so the caller asks again - the cache makes the second pass fast.
 */
export async function legsFor(meetings: MeetingRow[], budgetMs = 6500): Promise<{ legs: TravelLeg[]; more: boolean }> {
  const started = Date.now();
  const legs: TravelLeg[] = [];
  let more = false;
  for (const p of legPairs(meetings)) {
    if (Date.now() - started > budgetMs) {
      more = true;
      break;
    }
    const gap = gapSeconds(p.from, p.to);
    const base: TravelLeg = {
      ymd: p.ymd,
      fromId: p.from.id,
      toId: p.to.id,
      fromAddress: p.from.address ?? "",
      toAddress: p.to.address ?? "",
      gapSeconds: gap,
      seconds: null,
      meters: null,
      traffic: false,
      provider: null,
      verdict: "unknown",
    };
    try {
      const a = await geocode(base.fromAddress);
      if (!a) {
        legs.push({ ...base, error: `הכתובת ״${base.fromAddress}״ לא נמצאה במפה` });
        continue;
      }
      const b = await geocode(base.toAddress);
      if (!b) {
        legs.push({ ...base, error: `הכתובת ״${base.toAddress}״ לא נמצאה במפה` });
        continue;
      }
      const r = await route(a, b, new Date(p.from.ends_at));
      const approx = [a.approx ? base.fromAddress : null, b.approx ? base.toAddress : null].filter(Boolean) as string[];
      legs.push({
        ...base,
        seconds: r.seconds,
        meters: r.meters,
        traffic: r.traffic,
        provider: travelProvider(),
        verdict: verdictFor(r.seconds, gap),
        ...(approx.length ? { note: `מספר הבית לא נמצא במפה - לפי הרחוב בלבד: ${approx.join(", ")}` } : {}),
      });
    } catch (e) {
      legs.push({ ...base, error: (e instanceof Error ? e.message : String(e)).slice(0, 140) });
    }
  }
  return { legs, more };
}
