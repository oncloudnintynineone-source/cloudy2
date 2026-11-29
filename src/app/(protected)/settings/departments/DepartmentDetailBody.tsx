"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Anchor,
  Badge,
  Button,
  CopyButton,
  Divider,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconCopy, IconPlus } from "@tabler/icons-react";

import { showToastNotification } from "@/components/ToastNotification";
import type { Calendar } from "@/db/schema";
import {
  createDepartment,
  getDepartmentAccess,
  grantDepartmentAccess,
  renameDepartment,
  revokeDepartmentAccess,
  updateDepartmentAccess,
} from "@/lib/roster/actions";
import { departmentTreeRows, parentOptionsFor } from "@/lib/roster/hierarchy";
import type { DepartmentAccess, DepartmentAccessRole } from "@/lib/roster/shares";
import { validateCalendarForm, type CalendarFormValues } from "@/lib/roster/validate";
import { BUTTON_LOADER_PROPS } from "@/lib/theme";
import { EXTERNAL_LINK_PROPS } from "@/lib/ui/externalLink";
import { submitCrudForm } from "@/lib/ui/submitCrudForm";
import { showValidationFailure } from "@/lib/ui/validationFeedback";
import { ColorSwatchPicker } from "@/components/ColorSwatchPicker";
import { FormFooterActions } from "@/components/FormFooterActions";
import { CrossfadeSwap } from "@/components/CrossfadeSwap";
import { InlineError } from "@/components/InlineError";
import { LoadingStatus } from "@/components/LoadingStatus";
import { useOpenQuery } from "@/lib/loading/useOpenQuery";
import { MIN_SKELETON_HOLD_MS } from "@/lib/loading/minHoldLoading";
import { PickerField, type PickerBadgeItem } from "@/components/PickerField";
import { UserSelectModal } from "@/components/UserSelectModal";
import {
  ACCESS_ROLE_OPTIONS,
  AccessLevelSelect,
  AccessRoleBadge,
  AccessRow,
  accessRoleLabel,
} from "@/components/AccessRows";
import { departmentPickerOptions, selectionByGroup } from "@/lib/users/userSelect";

const mapDepartmentAccessError = () => "Couldn't load department access.";

export interface DepartmentDetailBodyProps {
  calendar: Calendar | null;
  departments: Calendar[];
  onSaved: (calendar: Calendar) => void;
  onCreate: () => void;
  onRequestDelete: (calendar: Calendar) => void;
}

/**
 * The department form + access manager body — the heavy half of the department
 * dialog, split into its own chunk so the departments route stays small. The
 * static chrome (`DepartmentDetail`) lazy-mounts this and dissolves the chunk
 * skeleton through `CrossfadeSwap`.
 *
 * Its access rows are the shared `AccessRows` recipe — the very same rows the
 * user modal renders, so the two managers can't drift apart again.
 */
export function DepartmentDetailBody({
  calendar,
  departments,
  onSaved,
  onCreate,
  onRequestDelete,
}: DepartmentDetailBodyProps) {
  const isEdit = calendar !== null;
  const calendarId = calendar?.id ?? null;

  const form = useForm<CalendarFormValues>({
    initialValues: {
      name: calendar?.name ?? "",
      color: calendar?.color ?? "",
      parentId: calendar?.parentId ?? "",
    },
    validate: (values) => validateCalendarForm(values),
    validateInputOnBlur: true,
  });

  // Self and descendants are excluded: choosing one of them would create a
  // cycle in the hierarchy.
  const parentOptions = useMemo(
    () => [
      { value: "", label: "No parent (top level)" },
      ...parentOptionsFor(departments, calendarId ?? "").map((dept) => ({
        value: dept.id,
        label: dept.name,
      })),
    ],
    [departments, calendarId],
  );

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<DepartmentAccessRole>("reader");
  const [adding, setAdding] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [updatingEmail, setUpdatingEmail] = useState<string | null>(null);
  const [parentPickerOpen, setParentPickerOpen] = useState(false);
  const loadAccess = useCallback(() => getDepartmentAccess(calendarId!), [calendarId]);
  const accessQuery = useOpenQuery<DepartmentAccess>({
    enabled: Boolean(calendarId),
    key: calendarId,
    load: loadAccess,
    mapError: mapDepartmentAccessError,
  });
  const data = accessQuery.data;
  const { reload: reloadAccess } = accessQuery;

  // The same option set as a badge-picker section for the Parent dialog:
  // parentable departments (self + descendants excluded) as nested tree rows,
  // so sub-departments indent under their parent. "No parent (top level)" is a
  // real selectable option (id ""), so the optional parent keeps the dialog's
  // required-single semantics.
  const parentPickerGroups = useMemo(() => {
    const allowedIds = new Set(
      parentOptionsFor(departments, calendarId ?? "").map((dept) => dept.id),
    );
    const rows = departmentTreeRows(
      departments.map((dept) => ({
        id: dept.id,
        name: dept.name,
        sortOrder: dept.sortOrder,
        parentId: dept.parentId,
      })),
    ).filter((row) => allowedIds.has(row.id));
    return [
      {
        label: "Departments",
        options: [
          { id: "", label: "No parent (top level)", depth: 0 },
          ...departmentPickerOptions(rows),
        ],
      },
    ];
  }, [departments, calendarId]);
  const parentPickerValues = useMemo(
    () => selectionByGroup(parentPickerGroups, [form.values.parentId ?? ""]),
    [parentPickerGroups, form.values.parentId],
  );
  const parentSummaryItem: PickerBadgeItem = {
    key: form.values.parentId ?? "",
    label:
      parentOptions.find((option) => option.value === form.values.parentId)?.label ??
      "No parent (top level)",
  };

  function applyParentPicker(values: Record<string, string[]>) {
    form.setFieldValue("parentId", Object.values(values).flat()[0] ?? "");
  }

  const reload = useCallback(async () => {
    reloadAccess();
  }, [reloadAccess]);

  const onSubmit = form.onSubmit(
    submitCrudForm({
      form,
      isEdit,
      create: createDepartment,
      update: (values) => renameDepartment(calendar!.id, values),
      success: { create: "Department created", update: "Department updated" },
      fieldMap: { name: "name", parentId: "parentId" },
      warnings: true,
      onSuccess: (_result, values) => {
        if (isEdit && calendar) {
          onSaved({
            ...calendar,
            name: values.name,
            color: values.color || null,
            parentId: values.parentId || null,
          });
        } else {
          onCreate();
        }
      },
    }),
    (errors) => showValidationFailure(errors, (field) => form.getInputNode(field)),
  );

  // Role changes apply immediately (same as the additional-access selectors)
  // and are written directly to Google's ACLs; the reload picks up the new
  // role from the ACLs, which the reconcile-on-read then preserves.
  async function handleAssignedRoleChange(accessEmail: string, nextRole: DepartmentAccessRole) {
    if (!calendar || updatingEmail) {
      return;
    }
    setUpdatingEmail(accessEmail);
    try {
      const result = await updateDepartmentAccess(calendar.id, accessEmail, nextRole);
      if (result.ok) {
        showToastNotification({ title: "Access level updated" });
        await reload();
      } else {
        notifications.show({ color: "red", message: result.error });
      }
    } finally {
      setUpdatingEmail(null);
    }
  }

  async function handleAdd() {
    if (!calendar || adding) {
      return;
    }
    setAdding(true);
    try {
      const result = await grantDepartmentAccess(calendar.id, email, role);
      if (result.ok) {
        showToastNotification({ title: "Access granted" });
        setEmail("");
        await reload();
      } else {
        notifications.show({ color: "red", message: result.error });
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleRoleChange(accessEmail: string, nextRole: DepartmentAccessRole) {
    if (!calendar || updatingEmail) {
      return;
    }
    setUpdatingEmail(accessEmail);
    try {
      const result = await updateDepartmentAccess(calendar.id, accessEmail, nextRole);
      if (result.ok) {
        showToastNotification({ title: "Access level updated" });
        await reload();
      } else {
        notifications.show({ color: "red", message: result.error });
      }
    } finally {
      setUpdatingEmail(null);
    }
  }

  async function handleRemove(accessEmail: string) {
    if (!calendar || removingEmail) {
      return;
    }
    setRemovingEmail(accessEmail);
    try {
      const result = await revokeDepartmentAccess(calendar.id, accessEmail);
      if (result.ok) {
        showToastNotification({ title: "Access removed" });
        await reload();
      } else {
        notifications.show({ color: "red", message: result.error });
      }
    } finally {
      setRemovingEmail(null);
    }
  }

  const addHref = calendar
    ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calendar.googleCalendarId)}`
    : undefined;

  return (
    <form onSubmit={onSubmit}>
      <Stack>
        <TextInput
          label="Name"
          required
          placeholder="Department name"
          {...form.getInputProps("name")}
        />
        <Stack gap={4} mt="md">
          <PickerField
            label="Parent department"
            // The modal also offers "No parent (top level)" explicitly; the ✕
            // is the one-tap path to the same value.
            items={form.values.parentId ? [parentSummaryItem] : []}
            onRemove={() => form.setFieldValue("parentId", "")}
            removeLabel={() => "Remove parent department"}
            empty={
              <Text size="sm" c="dimmed">
                No parent (top level)
              </Text>
            }
            triggerLabel="Select"
            onOpen={() => setParentPickerOpen(true)}
          />
          {form.errors.parentId && (
            <Text size="xs" c="red">
              {form.errors.parentId}
            </Text>
          )}
          {parentPickerOpen && (
            <UserSelectModal
              opened
              onClose={() => setParentPickerOpen(false)}
              title="Parent department"
              confirmLabel="Select"
              groups={parentPickerGroups}
              values={parentPickerValues}
              onConfirm={applyParentPicker}
              single
              zIndex={300}
            />
          )}
        </Stack>
        <Text size="sm" c="dimmed">
          Sub-departments are grouped under their parent: in parade state, the parent&apos;s
          headcount includes every department below it.
        </Text>
        {/* Swatch buttons (not an input), same no-keyboard rationale as the
              Role/Department badges in UserForm: tapping a swatch on mobile
              never raises the keyboard. */}
        <Stack gap={4} mt="md">
          <Text fw={500} size="sm">
            External event color
          </Text>
          <ColorSwatchPicker
            value={form.values.color ?? ""}
            onChange={(color) => form.setFieldValue("color", color)}
            autoRefId={calendar?.id ?? null}
          />
          <Text size="sm" c="dimmed">
            Color for events created directly in Google (no event type). Typed events use the color
            of their event type. Auto keeps the default color for this calendar.
          </Text>
        </Stack>

        {calendar && (
          <>
            <Divider label="Calendar access" labelPosition="left" my="sm" />

            {data?.syncWarning ? (
              <Text size="sm" c="orange">
                {data.syncWarning}
              </Text>
            ) : null}

            <Paper withBorder p="xs" radius="md">
              <Stack gap={6}>
                <Text size="sm" c="dimmed" style={{ wordBreak: "break-all" }}>
                  {calendar.googleCalendarId}
                </Text>
                <Group gap={6} wrap="wrap">
                  <CopyButton value={calendar.googleCalendarId}>
                    {({ copied, copy }) => (
                      <Button
                        size="xs"
                        variant="light"
                        leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                        onClick={copy}
                      >
                        {copied ? "Copied" : "Copy calendar ID"}
                      </Button>
                    )}
                  </CopyButton>
                  <Anchor href={addHref} {...EXTERNAL_LINK_PROPS} size="sm">
                    Add to my Google Calendar
                  </Anchor>
                </Group>
              </Stack>
            </Paper>

            <Text size="sm" c="dimmed">
              Assigned users are shared automatically — read only by default. Use the selector to
              give a user more access, or add other people with any access level.
            </Text>

            {accessQuery.status === "error" ? (
              <InlineError
                message={accessQuery.error ?? "Couldn't load department access."}
                onRetry={accessQuery.reload}
              />
            ) : (
              <CrossfadeSwap
                loading={
                  Boolean(calendarId) &&
                  accessQuery.status !== "ready"
                }
                minHoldMs={MIN_SKELETON_HOLD_MS}
                mode="overlay"
                animateHeight
                skeleton={
                  <Stack gap="sm">
                    <LoadingStatus label="Loading calendar access" />
                    <Skeleton height={40} radius="sm" />
                    <Skeleton height={40} radius="sm" />
                    <Skeleton height={40} radius="sm" />
                  </Stack>
                }
              >
              <>
                {data?.admin ? (
                  <Stack gap={6}>
                    <Text fw={600} size="sm">
                      Owner access
                    </Text>
                    <Group gap={6}>
                      <Badge color="brand">
                        {data.admin} · {accessRoleLabel("owner")}
                      </Badge>
                    </Group>
                  </Stack>
                ) : null}

                <Stack gap={6}>
                  <Text fw={600} size="sm">
                    Assigned users
                  </Text>
                  {data && data.assigned.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      No assigned users with an email in this department.
                    </Text>
                  ) : (
                    data?.assigned.map((assignedEmail) => {
                      const currentRole = data?.assignedRoles[assignedEmail] ?? "reader";
                      return (
                        <AccessRow
                          key={assignedEmail}
                          title={assignedEmail}
                          trailing={
                            <AccessLevelSelect
                              value={currentRole}
                              ariaLabel={`Access level for ${assignedEmail}`}
                              loading={updatingEmail === assignedEmail}
                              onChange={(next) => handleAssignedRoleChange(assignedEmail, next)}
                            />
                          }
                        />
                      );
                    })
                  )}
                </Stack>

                <Stack gap={6}>
                  <Stack gap={2}>
                    <Text fw={600} size="sm">
                      Granted access
                    </Text>
                    <Text size="xs" c="dimmed">
                      Users granted this calendar from their user settings. Change or remove the
                      grant there.
                    </Text>
                  </Stack>
                  {data && data.granted.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      No cross-department grants.
                    </Text>
                  ) : (
                    data?.granted.map((granted) => (
                      <AccessRow
                        key={granted.email}
                        title={granted.name}
                        subtitle={`${granted.email}${
                          granted.departmentName ? ` · ${granted.departmentName}` : ""
                        }`}
                        badge={<AccessRoleBadge role={granted.role} />}
                      />
                    ))
                  )}
                </Stack>

                <Stack gap={6}>
                  <Text fw={600} size="sm">
                    Additional access
                  </Text>
                  <Text size="xs" c="dimmed">
                    People without a user account. If the person is a roster user, grant them from
                    Users instead.
                  </Text>
                  {data && data.additional.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      No additional people are shared with this calendar.
                    </Text>
                  ) : (
                    data?.additional.map((rule) => (
                      <AccessRow
                        key={rule.email}
                        title={rule.email}
                        trailing={
                          <AccessLevelSelect
                            value={rule.role}
                            ariaLabel={`Access level for ${rule.email}`}
                            loading={updatingEmail === rule.email}
                            disabled={removingEmail === rule.email}
                            onChange={(next) => handleRoleChange(rule.email, next)}
                          />
                        }
                        onRemove={() => handleRemove(rule.email)}
                        removeAriaLabel={`Remove ${rule.email}`}
                        removeLoading={removingEmail === rule.email}
                      />
                    ))
                  )}
                </Stack>

                <Stack gap={4}>
                  <Select
                    label="Access level"
                    data={ACCESS_ROLE_OPTIONS}
                    value={role}
                    onChange={(value) => {
                      if (value) {
                        setRole(value as DepartmentAccessRole);
                      }
                    }}
                  />
                  <Group gap={4} wrap="nowrap">
                    <TextInput
                      placeholder="person@example.com"
                      aria-label="Email to share with"
                      value={email}
                      onChange={(e) => setEmail(e.currentTarget.value)}
                      style={{ flex: 1 }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAdd();
                        }
                      }}
                    />
                    <Button
                      loading={adding}
                      loaderProps={BUTTON_LOADER_PROPS}
                      leftSection={<IconPlus size={16} />}
                      onClick={handleAdd}
                    >
                      Add
                    </Button>
                  </Group>
                </Stack>
              </>
            </CrossfadeSwap>
            )}
          </>
        )}

        <FormFooterActions
          isEdit={isEdit}
          loading={form.submitting}
          submitLabel={isEdit ? "Save changes" : "Create department"}
          secondary={
            isEdit && calendar ? (
              <Button
                type="button"
                variant="light"
                color="red"
                onClick={() => onRequestDelete(calendar)}
              >
                Delete department
              </Button>
            ) : null
          }
        />
      </Stack>
    </form>
  );
}
