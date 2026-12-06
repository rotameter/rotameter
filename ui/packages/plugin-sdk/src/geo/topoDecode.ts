import { resolveCountryMeta } from "./isoCountries";

export const GEO_MAP_WIDTH = 960;
export const GEO_MAP_HEIGHT = 480;
const MIN_LAT = -60;
const MAX_LAT = 84;

export const GEO_SCALE_VARS = [
  "var(--geo-scale-0)",
  "var(--geo-scale-1)",
  "var(--geo-scale-2)",
  "var(--geo-scale-3)",
  "var(--geo-scale-4)",
  "var(--geo-scale-5)",
] as const;

export type GeoScaleBin = 0 | 1 | 2 | 3 | 4 | 5;

export interface TopoGeometry {
  type: "Polygon" | "MultiPolygon";
  id?: string;
  properties?: { name?: string };
  arcs: number[][] | number[][][];
}

export interface WorldTopoJson {
  type: "Topology";
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: {
    countries: {
      type: "GeometryCollection";
      geometries: TopoGeometry[];
    };
  };
}

export interface DecodedCountryShape {
  iso2: string;
  name: string;
  d: string;
  centroid: [number, number];
}

export interface GeoCountryDatum {
  country: string;
  visitors: number;
  pageviews?: number;
  visits?: number;
}

export function quantizeGeoValue(value: number, max: number): GeoScaleBin {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(max) || max <= 0) {
    return 0;
  }
  const ratio = Math.min(1, value / max);
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.6) return 3;
  if (ratio <= 0.8) return 4;
  return 5;
}

function projectLonLat(lon: number, lat: number): [number, number] {
  const clampedLat = Math.max(MIN_LAT, Math.min(MAX_LAT, lat));
  const x = ((lon + 180) / 360) * GEO_MAP_WIDTH;
  const y = ((MAX_LAT - clampedLat) / (MAX_LAT - MIN_LAT)) * GEO_MAP_HEIGHT;
  return [x, y];
}

function decodeArc(
  arc: number[][],
  scale: [number, number],
  translate: [number, number],
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  let qx = 0;
  let qy = 0;
  for (const delta of arc) {
    qx += delta[0] ?? 0;
    qy += delta[1] ?? 0;
    const lon = qx * scale[0] + translate[0];
    const lat = qy * scale[1] + translate[1];
    pts.push(projectLonLat(lon, lat));
  }
  return pts;
}

function ringToSvgPath(
  ringArcs: number[],
  decodedArcs: Array<Array<[number, number]>>,
): {
  path: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const pts: Array<[number, number]> = [];
  for (const arcIdx of ringArcs) {
    const raw = arcIdx < 0 ? decodedArcs[~arcIdx] : decodedArcs[arcIdx];
    if (!raw || raw.length === 0) continue;
    const oriented = arcIdx < 0 ? [...raw].reverse() : raw;
    for (let i = pts.length > 0 ? 1 : 0; i < oriented.length; i += 1) {
      pts.push(oriented[i]!);
    }
  }
  if (pts.length === 0) {
    return { path: "", minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  // Split ring segments crossing the antimeridian so Fiji / Russia don't draw horizontal streaks.
  const cmds: string[] = [];
  let minX = GEO_MAP_WIDTH;
  let maxX = 0;
  let minY = GEO_MAP_HEIGHT;
  let maxY = 0;
  let prevX = pts[0]![0];
  let prevY = pts[0]![1];
  cmds.push(`M${prevX.toFixed(1)},${prevY.toFixed(1)}`);
  minX = Math.min(minX, prevX);
  maxX = Math.max(maxX, prevX);
  minY = Math.min(minY, prevY);
  maxY = Math.max(maxY, prevY);
  for (let i = 1; i < pts.length; i += 1) {
    const [x, y] = pts[i]!;
    const op = Math.abs(x - prevX) > GEO_MAP_WIDTH * 0.45 ? "M" : "L";
    cmds.push(`${op}${x.toFixed(1)},${y.toFixed(1)}`);
    prevX = x;
    prevY = y;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  cmds.push("Z");
  return { path: cmds.join(""), minX, maxX, minY, maxY };
}

export function decodeWorldTopoJson(topology: WorldTopoJson): DecodedCountryShape[] {
  const scale: [number, number] = topology.transform?.scale ?? [1, 1];
  const translate: [number, number] = topology.transform?.translate ?? [0, 0];
  const decodedArcs = topology.arcs.map((arc) => decodeArc(arc, scale, translate));
  const shapes: DecodedCountryShape[] = [];

  for (const geom of topology.objects.countries.geometries) {
    const meta = resolveCountryMeta(geom.id, geom.properties?.name);
    if (!meta) continue;
    const polyList =
      geom.type === "Polygon" ? [geom.arcs as number[][]] : (geom.arcs as number[][][]);
    const pathParts: string[] = [];
    let bestArea = -1;
    let centroid: [number, number] = [GEO_MAP_WIDTH / 2, GEO_MAP_HEIGHT / 2];

    for (const rings of polyList) {
      for (let r = 0; r < rings.length; r += 1) {
        const res = ringToSvgPath(rings[r]!, decodedArcs);
        if (!res.path) continue;
        pathParts.push(res.path);
        if (r === 0) {
          const area = (res.maxX - res.minX) * (res.maxY - res.minY);
          if (area > bestArea) {
            bestArea = area;
            centroid = [(res.minX + res.maxX) / 2, (res.minY + res.maxY) / 2];
          }
        }
      }
    }

    if (pathParts.length > 0) {
      shapes.push({
        iso2: meta.iso2,
        name: meta.name,
        d: pathParts.join(" "),
        centroid,
      });
    }
  }

  return shapes;
}
