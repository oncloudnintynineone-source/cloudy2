"use client";

import { useCallback, useState } from "react";
import {
  ActionIcon,
  Avatar,
  Menu,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  useMantineColorScheme,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconBell,
  IconBook,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconLogout,
  IconMoon,
  IconSun,
  IconSunMoon,
  IconTag,
  IconUser,
} from "@tabler/icons-react";
import { signOut } from "next-auth/react";

import { APP_VERSION } from "@/lib/appVersion";
import { clearAllDashboardSnapshots } from "@/lib/dashboard/localStore";
import { clearEventHistoryCache } from "@/lib/events/historyCache";
import { useMotion } from "@/components/MotionProvider";
import { clearAllSavedPages } from "@/lib/pwa/client";
import { clearUiState } from "@/lib/ui/uiStateClient";

import { useReportActivity } from "./ActivityBar";
import { CalendarAccessModal } from "./CalendarAccessModal";
import { GuideSheet } from "./GuideSheet";
import { NotificationSettings } from "./NotificationSettings";
import { PreferencesModal } from "./PreferencesModal";

interface UserMenuProps {
  /** The user's full display name. */
  name: string;
  role: "admin" | "user";
  phone: string | null;
  /**
   * Which surface carries the trigger. The shell renders exactly **one**
   * instance per breakpoint — the header icon below `lg`, the sidebar's account
   * row at `lg`+ — so the four modals this component owns mount once. The
   * sidebar variant also drops its own Guide row, because the sidebar's utility
   * row owns that entry at `lg`+ (the header variant keeps it below `lg`).
   */
  variant?: "header" | "sidebar";
  /** Sidebar rail mode: the account row collapses to the avatar circle. */
  collapsed?: boolean;
}

/** Initials for the account row's avatar — the two words a name starts with. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "?";
  }
  const letters = words.slice(0, 2).map((word) => word[0]!.toUpperCase());
  return letters.join("") || "?";
}

/**
 * Sign-out is a hard navigation: next-auth's client clears the session cookie
 * through two uncacheable serverless round trips (GET /api/auth/csrf, then
 * POST /api/auth/signout) before `window.location.href` leaves for /login — on
 * a cold deployed function that reads as a dead page with no feedback. So the
 * click reports the global activity bar immediately, and this watchdog is the
 * last resort for the rare case where the fetches neither resolve nor reject
 * (hung function): the user still lands on /login instead of hanging forever.
 */
const SIGN_OUT_WATCHDOG_MS = 10_000;

const SCHEME_VALUES = ["light", "dark", "auto"] as const;
type Scheme = (typeof SCHEME_VALUES)[number];

const SCHEMES: { value: Scheme; label: string; icon: typeof IconSun }[] = [
  { value: "light", label: "Light theme", icon: IconSun },
  { value: "dark", label: "Dark theme", icon: IconMoon },
  { value: "auto", label: "System theme", icon: IconSunMoon },
];

export function UserMenu({ name, role, phone, variant = "header", collapsed }: UserMenuProps) {
  const sidebar = variant === "sidebar";
  const motion = useMotion();
  const [accessOpen, setAccessOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  // The stored scheme may be unset/unknown before first pick — normalize to
  // "auto" (system) so exactly one row is ever flagged active.
  const scheme = (SCHEME_VALUES as readonly string[]).includes(colorScheme)
    ? (colorScheme as Scheme)
    : "auto";
  const roleLabel = role === "admin" ? "Admin" : "User";
  const subtitle = [roleLabel, phone].filter(Boolean).join(" · ");

  // The global amber activity bar mirrors the sign-out flight (the dropdown's
  // close and the hard navigation otherwise give no in-page signal until the
  // browser's own tab spinner appears on the way to /login).
  useReportActivity(loggingOut, "auth:signout");

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    // The remembered-state cookie is per-device: drop it on sign-out so the
    // next account on this device starts from the defaults. The in-memory
    // history cache goes with it so the next account never paints the
    // previous user's event history on first open.
    clearUiState();
    clearEventHistoryCache();
    const watchdog = window.setTimeout(() => {
      // Deliberate full-page leave (same rationale as AppProviders' session
      // expiry redirect): the sign-out POST clears the session cookie server-
      // side and the SW must not soft-navigate back onto cached account pages.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }, SIGN_OUT_WATCHDOG_MS);
    try {
      // Purge the page caches BEFORE the sign-out fetches/navigation so the SW
      // can never serve the previous user's cached calendar mid-transition.
      // The device-local dashboard snapshot is purged alongside it so the next
      // account on a shared device can't paint the previous user's calendar.
      await Promise.all([clearAllSavedPages(), clearAllDashboardSnapshots()]);
      // On success next-auth assigns window.location.href = "/login"; this page
      // is normally gone before the await settles, and the watchdog dies with it.
      await signOut({ callbackUrl: "/login" });
      window.clearTimeout(watchdog);
    } catch {
      window.clearTimeout(watchdog);
      setLoggingOut(false);
      notifications.show({
        color: "red",
        message: "Couldn't sign out — check your connection and try again",
      });
    }
  }, [loggingOut]);

  return (
    <>
      <Menu
        shadow="md"
        width={240}
        position={sidebar ? "top-start" : "bottom-end"}
        withinPortal
        transitionProps={{
          transition: sidebar ? "pop-bottom-left" : "pop-top-right",
          duration: motion.duration.popover,
          timingFunction: motion.easing.out,
        }}
      >
        <Menu.Target>
          {sidebar ? (
            // The sidebar's account row: initials + name + role, or the avatar
            // circle alone in the 64px rail (label on a tooltip, like every
            // other rail control).
            <Tooltip label={name} position="right" withArrow disabled={!collapsed}>
              <UnstyledButton
                className={`c2-side-account${collapsed ? " c2-side-account--rail" : ""}`}
                aria-label={loggingOut ? "Signing out" : "Account and preferences"}
                disabled={loggingOut}
              >
                <Avatar className="c2-side-account__avatar" radius="sm" size={28} aria-hidden>
                  {initialsOf(name)}
                </Avatar>
                {!collapsed && (
                  <span className="c2-side-account__id">
                    <span className="c2-side-account__name">{name}</span>
                    <span className="c2-side-account__role">{roleLabel}</span>
                  </span>
                )}
              </UnstyledButton>
            </Tooltip>
          ) : (
            <ActionIcon
              variant="transparent"
              c="white"
              size="lg"
              aria-label={loggingOut ? "Signing out" : "Profile"}
              loading={loggingOut}
              disabled={loggingOut}
              loaderProps={{ type: "oval" }}
            >
              <IconUser size={18} />
            </ActionIcon>
          )}
        </Menu.Target>
        <Menu.Dropdown>
          {/* Profile header: full display name, never truncated. */}
          <Stack gap={0} px="md" py="sm">
            <Text size="sm" fw={700}>
              {name}
            </Text>
            {subtitle && (
              <Text size="xs" c="dimmed">
                {subtitle}
              </Text>
            )}
          </Stack>
          <Menu.Divider />
          <Menu.Item disabled leftSection={<IconTag size={16} />}>
            Version {APP_VERSION}
          </Menu.Item>
          <Menu.Divider />
          {SCHEMES.map(({ value, label, icon: Icon }) => (
            <Menu.Item
              key={value}
              leftSection={<Icon size={16} />}
              rightSection={scheme === value ? <IconCheck size={14} aria-hidden /> : undefined}
              aria-checked={scheme === value}
              role="menuitemradio"
              onClick={() => setColorScheme(value)}
            >
              {label}
            </Menu.Item>
          ))}
          {/* The in-app Guide (docs/ui-ux-improvements.md D2). Below `lg` this
              menu is the only way in; at `lg`+ the sidebar's own utility row
              carries it, so the item and its divider drop here and this variant
              never mounts a second GuideSheet. The dashboard additionally
              carries its own "?" in the toolbar. */}
          {!sidebar && (
            <>
              <Menu.Divider />
              <Menu.Item leftSection={<IconBook size={16} />} onClick={() => setGuideOpen(true)}>
                Guide
              </Menu.Item>
            </>
          )}
          <Menu.Divider />
          <Menu.Label>Settings</Menu.Label>
          <Menu.Item
            leftSection={<IconCalendarPlus size={16} />}
            onClick={() => setAccessOpen(true)}
          >
            Calendar Access
          </Menu.Item>
          <Menu.Item
            leftSection={<IconBell size={16} />}
            onClick={() => setNotificationsOpen(true)}
          >
            Notifications
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCalendarWeek size={16} />}
            onClick={() => setPreferencesOpen(true)}
          >
            Preferences
          </Menu.Item>
          <Menu.Item leftSection={<IconLogout size={16} />} onClick={() => void handleLogout()}>
            Log out
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <CalendarAccessModal opened={accessOpen} onClose={() => setAccessOpen(false)} />
      <NotificationSettings
        opened={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
      <PreferencesModal opened={preferencesOpen} onClose={() => setPreferencesOpen(false)} />
      {!sidebar && <GuideSheet opened={guideOpen} onClose={() => setGuideOpen(false)} />}
    </>
  );
}
