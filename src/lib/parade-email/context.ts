/**
 * Server-side gathering of one day's parade-state snapshot for the daily
 * email. Reuses the same shared pure helpers as the parade page (day/event
 * matching, department sections) so the email and the UI agree. Reads the
 * cached calendar range — never the raw Google client.
 */

import { fetchMonthEvents, listCalendars } from "@/lib/events/queries";
import {
  buildEventsByUser,
  eventCoversDay,
  filterParadeVisibleEvents,
  toParadeEvent,
  type ParadeEvent,
} from "@/lib/parade/dayEvents";
import { buildParadeSections, type ParadeSection } from "@/lib/parade/sections";
import { listEventTypes } from "@/lib/eventTypes/queries";
import { listUsers } from "@/lib/roster/queries";
import { getSettings } from "@/lib/settings/queries";

import type { ParadeEmailSection } from "./report";

export interface ParadeSnapshot {
  date: string;
  nameTemplate: string;
  sections: ParadeEmailSection[];
  /** Out-of-camp events per user (empty/absent = in camp). */
  eventsByUser: Map<string, ParadeEvent[]>;
}

function toEmailSection(section: ParadeSection<SnapshotUser>): ParadeEmailSection {
  return {
    name: section.name,
    users: section.users.map((user) => ({
      id: user.id,
      name: user.name,
      departmentName: user.departmentName,
    })),
    children: section.children.map(toEmailSection),
  };
}

interface SnapshotUser {
  id: string;
  name: string;
  departmentName: string | null;
  department: { id: string } | null;
}

/**
 * Load the org-wide snapshot for `date` (`YYYY-MM-DD`): every active roster
 * user grouped by department, with their out-of-camp events for that day.
 */
export async function loadParadeSnapshot(date: string): Promise<ParadeSnapshot> {
  const month = date.slice(0, 7);
  const [calendars, allUsers, settings, eventTypes] = await Promise.all([
    listCalendars(),
    listUsers(),
    getSettings(),
    listEventTypes(),
  ]);

  const events = await fetchMonthEvents({
    month,
    calendarIds: calendars.map((calendar) => calendar.id),
    typeFilter: [],
    userFilter: [],
  });

  // Event types the admin set to not appear in Parade State are fully ignored
  // here too, so the email never disagrees with the page.
  const hiddenEventTypes = new Set(
    eventTypes.filter((type) => type.showInParadeState === false).map((type) => type.name),
  );
  const dayEvents = filterParadeVisibleEvents(
    events.filter((event) => eventCoversDay(event, date)).map(toParadeEvent),
    hiddenEventTypes,
  );

  const activeUsers: SnapshotUser[] = allUsers
    .filter((user) => user.status === "active")
    .map((user) => ({
      id: user.id,
      name: user.name,
      departmentName: user.department?.name ?? null,
      department: user.department ? { id: user.department.id } : null,
    }));

  // Department-tagged events mark every active member of that department out
  // of camp, matching the Parade State page.
  const memberships = new Map<string, string[]>();
  for (const user of activeUsers) {
    if (!user.department) continue;
    const list = memberships.get(user.department.id);
    if (list) {
      list.push(user.id);
    } else {
      memberships.set(user.department.id, [user.id]);
    }
  }

  const eventsByUser = buildEventsByUser(dayEvents, memberships);

  const sections = buildParadeSections(activeUsers, calendars).map(toEmailSection);

  return {
    date,
    nameTemplate: settings.nameTemplate,
    sections,
    eventsByUser,
  };
}
