/**
 * KAH group capabilities.
 *
 * The two reads carry the `kah` guard rather than `session`, because that is the
 * rule `/kah-status` applies: an admin, or a member of any KAH group. The page
 * has no other entry point and no role that implies it, so a guard expressed as
 * "any signed-in user" would hand a staff session a roster-wide view of who is
 * away — which is precisely the capability the interface withholds.
 *
 * The writes are plain admin: Settings → KAH Groups is an admin tab.
 */

import { fromAction, ok, type EndpointMap } from "@/lib/api/handler";
import { ID_PARAMS, KAH_GROUP_CREATE_SPEC, type InputOf } from "@/lib/api/inputs";
import { createKahGroup, deleteKahGroup, updateKahGroup } from "@/lib/kah/actions";
import { listKahGroupsWithMembers } from "@/lib/kah/queries";

type KahGroupInput = InputOf<typeof KAH_GROUP_CREATE_SPEC>;

/**
 * The group form values. `memberIds` arrives as the picker submitted it: the
 * action normalizes the list and drops ids that are not roster users, so this
 * boundary checks that it is an array of id-shaped strings and nothing more.
 */
function toFormValues(input: KahGroupInput) {
  return {
    name: input.name,
    minPercentage: input.minPercentage,
    memberIds: input.memberIds,
  };
}

export const kahGroupEndpoints: EndpointMap<
  "kahGroups.list" | "kahGroups.read" | "kahGroups.create" | "kahGroups.update" | "kahGroups.delete"
> = {
  "kahGroups.list": {
    handler: async () => {
      const groups = await listKahGroupsWithMembers();
      return ok({ groups });
    },
  },

  "kahGroups.read": {
    params: ID_PARAMS,
    handler: async (context) => {
      const groups = await listKahGroupsWithMembers();
      const group = groups.find((row) => row.id === context.params.id);
      if (!group) {
        return fromAction({ ok: false, error: "No KAH group has that id", code: "NOT_FOUND" });
      }
      return ok({ group });
    },
  },

  "kahGroups.create": {
    input: { spec: KAH_GROUP_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(await createKahGroup(toFormValues(context.input as KahGroupInput)), 201),
  },

  "kahGroups.update": {
    params: ID_PARAMS,
    input: { spec: KAH_GROUP_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(
        await updateKahGroup(context.params.id, toFormValues(context.input as KahGroupInput)),
      ),
  },

  // Idempotent like the UI: `deleteKahGroup` answers `{ok: true}` for an id that
  // is already gone, so a repeated delete is a 200 and not a 404.
  "kahGroups.delete": {
    params: ID_PARAMS,
    handler: async (context) => fromAction(await deleteKahGroup(context.params.id)),
  },
};
