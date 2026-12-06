import { describe, expect, it } from "bun:test";
import { filterPaletteItems, type CommandPaletteItem } from "../index";

describe("CommandPalette filterPaletteItems", () => {
  const items: CommandPaletteItem[] = [
    {
      id: "1",
      group: "Navigation",
      label: "Acquisition",
      subtitle: "reports/acquisition",
      onSelect: () => {},
    },
    {
      id: "2",
      group: "Dashboard",
      label: "Executive Overview",
      subtitle: "Weekly KPIs",
      onSelect: () => {},
    },
    { id: "3", group: "Funnel", label: "SaaS Pricing to Purchase", onSelect: () => {} },
  ];

  it("returns all items when query is empty and filters across label, group, and subtitle", () => {
    expect(filterPaletteItems(items, "")).toHaveLength(3);
    expect(filterPaletteItems(items, "  ")).toHaveLength(3);
    expect(filterPaletteItems(items, "acquisition").map((i) => i.id)).toEqual(["1"]);
    expect(filterPaletteItems(items, "weekly").map((i) => i.id)).toEqual(["2"]);
    expect(filterPaletteItems(items, "funnel").map((i) => i.id)).toEqual(["3"]);
    expect(filterPaletteItems(items, "nonexistent")).toHaveLength(0);
  });
});
