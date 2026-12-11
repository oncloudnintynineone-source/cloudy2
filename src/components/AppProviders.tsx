"use client";

import { useEffect, type ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { useMediaQuery } from "@mantine/hooks";

import { OfflineBanner } from "@/components/OfflineBanner";
import { SystemBarSync } from "@/components/SystemBarSync";
import { ToastNotificationProvider } from "@/components/ToastNotification";
import { SWUpdateNotice } from "@/components/SWUpdateNotice";
import { useStaleDocumentReconcile } from "@/lib/pwa/client";
import { usePageZoomMeta } from "@/lib/ui/pageZoomClient";
import { isLowEndDevice } from "@/lib/motion/lowEndDevice";
import { DESKTOP_MEDIA_QUERY, theme } from "@/lib/theme";

function useLowEndMotionTier() {
  // Collapse compositor-bound motion on genuinely weak devices (the
  // `c2-low-end` CSS tier). Applied as a class after mount rather than baked
  // into the motion tokens at module load: the server renders the default
  // durations, so a module-level device check would cause a hydration mismatch
  // on every inline transition.
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const caps = navigator as Navigator & { deviceMemory?: number };
    if (
      isLowEndDevice({
        hardwareConcurrency: caps.hardwareConcurrency,
        deviceMemory: caps.deviceMemory,
      })
    ) {
      document.documentElement.classList.add("c2-low-end");
    }
  }, []);
}

function useSessionExpiryRedirect() {
  // The SW posts this when a background revalidation lands on /login
  // (session expired on a cached device). Purge is already done in the SW —
  // here we just leave the stale page.
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "cloudy2:session-expired") {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handler as EventListener);
      return () =>
        navigator.serviceWorker.removeEventListener("message", handler as EventListener);
    }
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);
}

// React 19.2 warns when a `<script>` element is rendered inside a React
// component on the client. Mantine's `ColorSchemeScript` (root layout `<head>`)
// renders exactly that, and Next 16.2+ re-renders the head during soft
// navigation — so the warning fires on every page change. It is a known false
// positive (cf. shadcn-ui/ui#10104, next-themes#387): the script only needs to
// run once, server-side, to set `data-mantine-color-scheme` before paint, and
// it does. The warning is dev-only (production React omits the check), so
// filter just that one message in development to keep the console clean.
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    if (
      typeof args[0] === "string" &&
      args[0].includes("Encountered a script tag while rendering React component")
    ) {
      return;
    }
    originalConsoleError.apply(console, args);
  };
}

/**
 * Client-side provider wrapper: the theme contains function values
 * (`components.Input.vars`), which cannot cross the server → client
 * component boundary, so MantineProvider must mount on the client.
 */
export default function AppProviders({ children }: { children: ReactNode }) {
  // A cached document is always served instantly, so a stale one reconciles
  // itself against the network right after paint (docs/pwa-offline.md §1.5).
  useStaleDocumentReconcile();
  // If the SW detected a session expiry while revalidating a cached page,
  // leave the stale view for /login — the caches are already purged in the SW.
  useSessionExpiryRedirect();
  // Drop compositor-bound motion on genuinely weak devices (see the hook).
  useLowEndMotionTier();
  // Next re-renders the head metadata on soft navigation, which can hand back a
  // pristine viewport meta and silently undo the remembered page zoom
  // (src/lib/ui/pageZoom.ts) — re-assert it after every navigation.
  usePageZoomMeta();
  // Mantine's toasts (errors, validation failures, pre-flight advisories — every
  // confirmation is a Toast Notification instead) default to the bottom-right
  // corner, which is exactly where the FloatingToolbar FABs sit on mobile (both
  // portaled to <body>) — a toast would cover the button the user just tapped.
  // Mobile gets top-center instead; desktop has no FABs, so bottom-right stays.
  // `useMediaQuery` resolves after mount, before any notification exists.
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <SystemBarSync />
      <Notifications position={isDesktop ? "bottom-right" : "top-center"} />
      <OfflineBanner />
      <ToastNotificationProvider>
        <SWUpdateNotice />
        {children}
      </ToastNotificationProvider>
    </MantineProvider>
  );
}
