/**
 * The desktop sidebar's information architecture — the pure half.
 *
 * The shell builds one flat, badge-annotated nav list (role- and KAH-gated);
 * this maps it onto the sidebar's zones: two labelled primary groups and a
 * quiet utility row at the foot of the scroll area. The mobile footer keeps its
 * own fixed `RAIL_ORDER` (`src/lib/bottomNav.ts`) and is deliberately not
 * modelled here — the two surfaces answer different questions (reachability in
 * one tap vs. structure at a glance).
 *
 * Rules (docs/desktop-responsive.md §1.2):
 * - Relative order inside a zone is the flat list's order, so regrouping never
 *   moves a destination out from under the user's muscle memory.
 * - A group whose items are all gated off prints no label — an empty heading is
 *   noise, and a group of one is a primary item in disguise.
 * - Settings is a low-frequency utility rather than a destination, so it rides
 *   the utility row instead of a labelled group of one.
 * - An href this map does not know lands in the first group: a newly added page
 *   is always reachable rather than silently dropped.
 */

/** A nav item as far as this model is concerned — only the href is structural. */
interface Zonable {
  href: string;
}

export const SIDEBAR_GROUP_LABELS = {
  workspace: "Workspace",
  mine: "My work",
} as const;

export type SidebarGroupId = keyof typeof SIDEBAR_GROUP_LABELS;

/** Primary groups in display order; the utility row is not a labelled group. */
export const SIDEBAR_GROUP_ORDER: readonly SidebarGroupId[] = ["workspace", "mine"];

const ZONE_BY_HREF: Record<string, SidebarGroupId | "utility"> = {
  "/dashboard": "workspace",
  "/parade-state": "workspace",
  "/contacts": "workspace",
  "/double-booking": "mine",
  "/my-events": "mine",
  "/kah-status": "mine",
  "/settings": "utility",
};

export interface SidebarGroup<T> {
  id: SidebarGroupId;
  label: string;
  items: T[];
}

export interface SidebarSections<T> {
  /** Primary groups in display order, empty ones already dropped. */
  groups: SidebarGroup<T>[];
  /** The quiet row at the foot of the scroll area (Settings for admins). */
  utility: T[];
}

/**
 * Partition the shell's flat nav list into the sidebar's zones. The flat list
 * is the single source of truth for *visibility* (role / KAH gating happens
 * where the list is built), so this only decides *placement*.
 */
export function buildSidebarSections<T extends Zonable>(items: readonly T[]): SidebarSections<T> {
  const groups = SIDEBAR_GROUP_ORDER.map((id) => ({
    id,
    label: SIDEBAR_GROUP_LABELS[id],
    items: [] as T[],
  }));
  const byId = new Map(groups.map((group) => [group.id, group]));
  const utility: T[] = [];

  for (const item of items) {
    const zone = ZONE_BY_HREF[item.href] ?? SIDEBAR_GROUP_ORDER[0];
    if (zone === "utility") {
      utility.push(item);
    } else {
      byId.get(zone)!.items.push(item);
    }
  }

  return { groups: groups.filter((group) => group.items.length > 0), utility };
}
