import { describe, expect, it } from "vitest";

import { buildSidebarSections, type SidebarGroup } from "./sidebarNav";

/** The shell's flat list, in the order it builds it (admin, KAH visible). */
const ADMIN_ITEMS = [
  { href: "/dashboard" },
  { href: "/parade-state" },
  { href: "/contacts" },
  { href: "/double-booking" },
  { href: "/my-events" },
  { href: "/kah-status" },
  { href: "/settings" },
];

const labels = (groups: SidebarGroup<{ href: string }>[]) =>
  groups.map((group) => `${group.label}: ${group.items.map((item) => item.href).join(", ")}`);

describe("buildSidebarSections", () => {
  it("groups the destinations under the two labelled sections", () => {
    expect(labels(buildSidebarSections(ADMIN_ITEMS).groups)).toEqual([
      "Workspace: /dashboard, /parade-state, /contacts",
      "My work: /double-booking, /my-events, /kah-status",
    ]);
  });

  it("keeps the flat list's relative order inside each group", () => {
    const shuffled = [
      { href: "/my-events" },
      { href: "/contacts" },
      { href: "/double-booking" },
      { href: "/dashboard" },
    ];
    const { groups } = buildSidebarSections(shuffled);
    expect(groups.map((group) => group.items.map((item) => item.href))).toEqual([
      ["/contacts", "/dashboard"],
      ["/my-events", "/double-booking"],
    ]);
  });

  it("puts Settings in the utility row, never in a group of one", () => {
    const { groups, utility } = buildSidebarSections(ADMIN_ITEMS);
    expect(utility).toEqual([{ href: "/settings" }]);
    expect(groups.some((group) => group.items.some((item) => item.href === "/settings"))).toBe(
      false,
    );
  });

  it("drops a group whose items are all gated off", () => {
    const staffItems = [{ href: "/dashboard" }, { href: "/parade-state" }, { href: "/contacts" }];
    const { groups, utility } = buildSidebarSections(staffItems);
    expect(groups.map((group) => group.id)).toEqual(["workspace"]);
    expect(utility).toEqual([]);
  });

  it("never loses an href the zone map does not know", () => {
    const { groups } = buildSidebarSections([{ href: "/dashboard" }, { href: "/new-page" }]);
    expect(groups[0].items.map((item) => item.href)).toEqual(["/dashboard", "/new-page"]);
  });

  it("returns no groups for an empty list (nothing to label)", () => {
    expect(buildSidebarSections([])).toEqual({ groups: [], utility: [] });
  });
});
