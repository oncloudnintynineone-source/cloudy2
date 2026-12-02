"use client";

import { Button, Group, Stack, Text, TextInput, useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconFilter, IconShare } from "@tabler/icons-react";

import { ConfirmModal } from "@/components/ConfirmModal";
import { MotionModal } from "@/components/MotionModal";
import { BUTTON_LOADER_PROPS, NARROW_MEDIA_QUERY } from "@/lib/theme";
import type { DashboardViewKind, DashboardViewTab } from "@/lib/dashboardViews/views";
import { DASHBOARD_VIEW_NAME_MAX_LENGTH } from "@/lib/dashboardViews/views";
import { ShareViewDialog } from "./ShareViewDialog";
import { ViewTypePicker } from "./ViewTypePicker";

/**
 * The three dialogs the view list's ⋮ menu opens — the Edit-view dialog
 * (name + type + the per-view Filters entry + Share), the Share dialog, and the
 * delete confirm. They were the Manage-views modal's nested dialogs; the modal
 * shell is gone (the list itself carries drag + ⋮ now) and these survive,
 * hosted once by `ViewActionsProvider` so the desktop strip tab and a gallery
 * card open the same dialogs.
 */

export interface ViewActionDialogsProps {
  editing: DashboardViewTab | null;
  editName: string;
  editKind: DashboardViewKind;
  editBusy: boolean;
  onEditNameChange: (value: string) => void;
  onEditKindChange: (kind: DashboardViewKind) => void;
  onCancelEdit: () => void;
  onSubmitEdit: () => void;
  onEditFilters: (tab: DashboardViewTab) => void;
  onShareFromEdit: (tab: DashboardViewTab) => void;
  sharing: DashboardViewTab | null;
  onCloseShare: () => void;
  deleting: DashboardViewTab | null;
  deletingBusy: boolean;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

export function ViewActionDialogs({
  editing,
  editName,
  editKind,
  editBusy,
  onEditNameChange,
  onEditKindChange,
  onCancelEdit,
  onSubmitEdit,
  onEditFilters,
  onShareFromEdit,
  sharing,
  onCloseShare,
  deleting,
  deletingBusy,
  onCancelDelete,
  onConfirmDelete,
}: ViewActionDialogsProps) {
  const theme = useMantineTheme();
  const isDesktop = useMediaQuery(`(min-width: ${theme.breakpoints.lg})`);
  const isNarrow = useMediaQuery(NARROW_MEDIA_QUERY);

  return (
    <>
      <MotionModal
        opened={editing !== null}
        onClose={onCancelEdit}
        title="Edit view"
        centered
        size={isNarrow ? "xs" : isDesktop ? "md" : "sm"}
        // Stack above the view gallery (200) that hosts the ⋮ menu.
        zIndex={300}
      >
        <Stack>
          <TextInput
            label="Name"
            value={editName}
            maxLength={DASHBOARD_VIEW_NAME_MAX_LENGTH}
            onChange={(event) => onEditNameChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSubmitEdit();
              }
            }}
            autoFocus
          />
          <div>
            <Text fw={600} size="sm" mb={6}>
              View type
            </Text>
            <ViewTypePicker
              value={editKind}
              disabledKind={editing?.kind}
              onSelect={onEditKindChange}
              variant="thumbnail"
            />
          </div>
          <div>
            <Text fw={600} size="sm" mb={6}>
              Filters
            </Text>
            <Button
              variant="default"
              leftSection={<IconFilter size={16} />}
              fullWidth
              onClick={() => {
                if (!editing) return;
                onEditFilters(editing);
              }}
            >
              Edit filters&hellip;
            </Button>
            <Text size="xs" c="dimmed" mt={6}>
              Opens this view&rsquo;s filter dialog (switches to it first).
            </Text>
          </div>
          <div>
            <Button
              variant="default"
              leftSection={<IconShare size={16} />}
              fullWidth
              disabled={!editing || editKind !== editing.kind || editName.trim() !== editing.name}
              onClick={() => {
                if (!editing) return;
                onShareFromEdit(editing);
              }}
            >
              Share view&hellip;
            </Button>
            <Text size="xs" c="dimmed" mt={6}>
              Shares the saved definition. Save changes first to share them.
            </Text>
          </div>
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={onCancelEdit}>
              Cancel
            </Button>
            <Button
              disabled={!editing || (editKind === editing.kind && editName.trim() === editing.name)}
              loading={editBusy}
              loaderProps={BUTTON_LOADER_PROPS}
              onClick={onSubmitEdit}
            >
              Save
            </Button>
          </Group>
        </Stack>
      </MotionModal>

      <ShareViewDialog tab={sharing} onClose={onCloseShare} />

      <ConfirmModal
        opened={deleting !== null}
        onClose={onCancelDelete}
        title="Delete view"
        message={<>Delete &ldquo;{deleting?.name}&rdquo;?</>}
        loading={deletingBusy}
        onConfirm={onConfirmDelete}
        zIndex={300}
      >
        <Text size="sm" c="dimmed">
          This only removes the view — your events and their filters are untouched.
        </Text>
      </ConfirmModal>
    </>
  );
}
