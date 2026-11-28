/**
 * The endpoint map: capability id → what to run.
 *
 * The type is the point. `Record<CapabilityId, Endpoint>` means the compiler
 * checks both directions of the parity promise at build time: a capability
 * registered in `src/lib/api/capabilities.ts` with no entry here is a missing
 * property, and an entry whose id is not in the registry is an unknown property.
 * A capability can therefore never be reachable-but-broken, nor implemented but
 * unregistered (which would make it invisible to the parity test that reads the
 * registry).
 *
 * Nothing here imports a route file, so the map can be loaded by a unit test
 * without Next's request machinery — but note that it *does* load every domain
 * module behind the handlers, which is why the registry itself stays free of
 * those imports.
 */

import type { Endpoint } from "@/lib/api/handler";
import type { CapabilityId } from "@/lib/api/capabilities";
import { departmentEndpoints } from "@/lib/api/handlers/departments";
import { eventEndpoints } from "@/lib/api/handlers/events";
import { eventTypeEndpoints } from "@/lib/api/handlers/eventTypes";
import { kahGroupEndpoints } from "@/lib/api/handlers/kahGroups";
import { rosterEndpoints } from "@/lib/api/handlers/roster";

export const endpoints: Record<CapabilityId, Endpoint> = {
  ...eventEndpoints,
  ...rosterEndpoints,
  ...departmentEndpoints,
  ...eventTypeEndpoints,
  ...kahGroupEndpoints,
};
