import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  GEO_SCALE_VARS,
  decodeWorldTopoJson,
  getVisualization,
  quantizeGeoValue,
  type WorldTopoJson,
} from "../index";

describe("Geo choropleth TopoJSON decoding and SDK registration", () => {
  const atlasPath = new URL("../../node_modules/world-atlas/countries-110m.json", import.meta.url);
  const topology = JSON.parse(readFileSync(atlasPath, "utf8")) as WorldTopoJson;
  const shapes = decodeWorldTopoJson(topology);

  test("decodes Natural Earth 110m world geometries into ISO alpha-2 SVG paths", () => {
    expect(shapes.length).toBeGreaterThanOrEqual(165);
    expect(shapes.some((s) => s.iso2 === "US" && s.name === "United States")).toBe(true);
    expect(shapes.some((s) => s.iso2 === "GB" && s.name === "United Kingdom")).toBe(true);
    expect(shapes.some((s) => s.iso2 === "DE" && s.name === "Germany")).toBe(true);
    expect(shapes.some((s) => s.iso2 === "JP" && s.name === "Japan")).toBe(true);
    expect(shapes.some((s) => s.iso2 === "AQ")).toBe(false);

    for (const shape of shapes) {
      expect(shape.d.startsWith("M")).toBe(true);
      expect(shape.d.endsWith("Z")).toBe(true);
      expect(Number.isFinite(shape.centroid[0])).toBe(true);
      expect(Number.isFinite(shape.centroid[1])).toBe(true);
    }
  });

  test("quantizes country counts into --geo-scale-0..5 bins", () => {
    expect(GEO_SCALE_VARS).toHaveLength(6);
    expect(quantizeGeoValue(0, 100)).toBe(0);
    expect(quantizeGeoValue(10, 100)).toBe(1);
    expect(quantizeGeoValue(35, 100)).toBe(2);
    expect(quantizeGeoValue(55, 100)).toBe(3);
    expect(quantizeGeoValue(75, 100)).toBe(4);
    expect(quantizeGeoValue(100, 100)).toBe(5);
  });

  test("registers geo_choropleth as a reusable plugin-sdk visualization", () => {
    const viz = getVisualization("geo_choropleth");
    expect(viz).toBeDefined();
    expect(viz?.label).toBe("World Geo Choropleth");
  });
});
