"use client";

import { Button, Box, Group, Paper, SegmentedControl, Stack, Text } from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";

import { showToastNotification } from "@/components/ToastNotification";
import { useActivityRefresh } from "@/components/ActivityBar";
import { clearAllDashboardSnapshots } from "@/lib/dashboard/localStore";
import { updateFeatureFlags, type SettingsActionResult } from "@/lib/settings/actions";
import {
  FEATURE_FLAGS,
  validateFeatureFlags,
  type DesktopChrome,
  type FeatureFlagKey,
} from "@/lib/settings/featureFlags";
import {
  motionStyleVars,
  resolveMotion,
  type MotionProfile,
} from "@/lib/motion/profile";
import { CONTENT_ENTER_CLASS } from "@/lib/loading/contentEnter";
import { BUTTON_LOADER_PROPS } from "@/lib/theme";
import { notifyPrefsChanged } from "@/lib/ui/prefsChanged";
import { showValidationFailure } from "@/lib/ui/validationFeedback";

/** A small replayable set of animations (badge pop, chip settle, pill entrance)
 *  that re-runs whenever the selected profile changes, so the cadence, easing and
 *  bounce are visible before saving. The wrapper carries the profile's `--c2-*`
 *  vars inline so the preview reflects the *unsaved* selection. `aria-hidden`:
 *  the preview is illustrative, not interactive. */
function MotionPreview({ value }: { value: MotionProfile }) {
  const vars = motionStyleVars(resolveMotion(value));
  return (
    <div className="c2-motion-preview" style={vars} key={value} aria-hidden>
      <span className="c2-motion-preview-badge c2-badge-tick">3</span>
      <span className="c2-motion-preview-chip c2-chip-settle">Settle</span>
      <span className="c2-motion-preview-pill c2-glass-surface">Reveal</span>
      <span className="c2-motion-preview-modal">
        <span className="c2-motion-preview-modal-bar" />
        <span className="c2-motion-preview-modal-line" />
      </span>
    </div>
  );
}

/** A wireframe of the desktop chrome row each option picks: the rail variant
 *  shows the saved views beside the date controls, the compact variant folds
 *  them into a navigator slab. Deliberately abstract (blocks, not labels) — it
 *  shows the *shape*, which is what the setting changes. `aria-hidden`: the
 *  preview is illustrative, not interactive. */
function DesktopChromePreview({ value }: { value: DesktopChrome }) {
  const rail = value === "rail";
  return (
    <Box className="c2-chrome-preview" key={value} aria-hidden mt={6}>
      {rail ? (
        <>
          <span className="c2-chrome-preview-tab" data-active="true" />
          <span className="c2-chrome-preview-tab" />
          <span className="c2-chrome-preview-tab" />
          <span className="c2-chrome-preview-add" />
          <span className="c2-chrome-preview-divider" />
          <span className="c2-chrome-preview-label" />
          <span className="c2-chrome-preview-circle" />
          <span className="c2-chrome-preview-circle" />
          <span className="c2-chrome-preview-action" />
          <span className="c2-chrome-preview-action" />
        </>
      ) : (
        <>
          <span className="c2-chrome-preview-slab">
            <span className="c2-chrome-preview-tab" data-active="true" />
            <span className="c2-chrome-preview-divider" />
            <span className="c2-chrome-preview-label" />
            <span className="c2-chrome-preview-circle" />
            <span className="c2-chrome-preview-circle" />
          </span>
          <span className="c2-chrome-preview-action" data-solid="brand" />
          <span className="c2-chrome-preview-action" data-solid="accent" />
        </>
      )}
    </Box>
  );
}

/** Feature-specific live preview; null for flags without one. The page/control
 *  rendering stays generic — a future flag adds its preview renderer here. */
function previewFor(key: FeatureFlagKey, value: string) {
  if (key === "motionProfile") {
    return <MotionPreview value={value as MotionProfile} />;
  }
  if (key === "desktopChrome") {
    return <DesktopChromePreview value={value as DesktopChrome} />;
  }
  return null;
}

interface FeatureFlagsFormProps {
  /** Resolved values for every registered flag (keys = settings columns). */
  initialValues: Record<FeatureFlagKey, string>;
}

export function FeatureFlagsForm({ initialValues }: FeatureFlagsFormProps) {
  const refreshAfterSave = useActivityRefresh("feature-flags:save");

  const form = useForm<Record<FeatureFlagKey, string>>({
    initialValues,
    validate: (values) => validateFeatureFlags(values),
    validateInputOnBlur: true,
  });

  const onSubmit = form.onSubmit(
    async (values) => {
      const result: SettingsActionResult = await updateFeatureFlags(values);

      if (result.ok) {
        // Both live flags ride the dashboard's shared config, which the calendar
        // captures in its device-local snapshot. Drop those snapshots and tell a
        // mounted dashboard to re-read in place — the same handoff the
        // Preferences modal makes (D5) — otherwise a flipped `desktopChrome`
        // (or motion profile) only lands after a lucky reload, which reads as a
        // flag that does nothing.
        try {
          await clearAllDashboardSnapshots();
        } catch (error) {
          console.error("[feature-flags] Failed to clear dashboard snapshots", error);
        }
        notifyPrefsChanged();
        showToastNotification({ title: "Feature flags updated" });
        refreshAfterSave();
        return;
      }

      notifications.show({ color: "red", message: result.error });
    },
    (errors) => showValidationFailure(errors, (field) => form.getInputNode(field)),
  );

  return (
    <Paper withBorder p="sm" className={CONTENT_ENTER_CLASS} maw={720}>
      <form onSubmit={onSubmit}>
        <Stack gap="md">
          {FEATURE_FLAGS.map((def) => (
            <Stack key={def.key} gap={4}>
              <Text fw={500} size="sm">
                {def.label}
              </Text>
              <Text size="xs" c="dimmed">
                {def.description}
              </Text>
              <SegmentedControl
                data={def.options.map((option) => ({
                  value: option,
                  label: (def.optionLabels as Record<string, string>)[option],
                }))}
                {...form.getInputProps(def.key)}
              />
              {previewFor(def.key, form.values[def.key])}
            </Stack>
          ))}

          <Group justify="flex-end">
            <Button type="submit" loading={form.submitting} loaderProps={BUTTON_LOADER_PROPS}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Paper>
  );
}
