import { describe, expect, it } from "vitest";

import {
  DEFAULT_TOAST_DURATION_MS,
  WARNING_TOAST_DURATION_MS,
  resolveToast,
  toastAnnouncement,
  TOAST_TONES,
  type ToastAction,
} from "./toastModel";

const viewEvent: ToastAction = { label: "View event", onClick: () => {} };

describe("resolveToast", () => {
  it("defaults to an inert success confirmation on the success cadence", () => {
    const toast = resolveToast({ title: "View deleted" });
    expect(toast).toMatchObject({
      title: "View deleted",
      action: null,
      tone: "success",
      duration: DEFAULT_TOAST_DURATION_MS,
      persist: false,
    });
    expect(toast.vars).toBe(TOAST_TONES.success);
  });

  it("gives a warning the longer cadence so the extra copy can be read", () => {
    const toast = resolveToast({ title: "Created with warnings", tone: "warning" });
    expect(toast.duration).toBe(WARNING_TOAST_DURATION_MS);
    expect(toast.vars).toBe(TOAST_TONES.warning);
  });

  it("keeps an explicit duration for either tone", () => {
    expect(resolveToast({ title: "a", duration: 1200 }).duration).toBe(1200);
    expect(resolveToast({ title: "a", tone: "warning", duration: 1200 }).duration).toBe(1200);
  });

  it("carries the action through so the surface renders a button with a sweep", () => {
    const toast = resolveToast({ title: "Event created", action: viewEvent });
    expect(toast.action).toBe(viewEvent);
  });

  it("rejects a persist sweep with nothing to tap", () => {
    const toast = resolveToast({ title: "New version available", persist: true });
    expect(toast.persist).toBe(false);
  });

  it("keeps the persist sweep when there is an action to act on it", () => {
    const toast = resolveToast({ title: "New version available", action: viewEvent, persist: true });
    expect(toast.persist).toBe(true);
  });

  it("keeps a secondary line and drops a blank one", () => {
    expect(resolveToast({ title: "a", detail: "  Could not sync  " }).detail).toBe(
      "Could not sync",
    );
    expect(resolveToast({ title: "a", detail: "   " }).detail).toBeNull();
    expect(resolveToast({ title: "a" }).detail).toBeNull();
  });
});

describe("toastAnnouncement", () => {
  it("names the outcome alone when there is nothing to do", () => {
    expect(toastAnnouncement("Department deleted")).toBe("Department deleted");
  });

  it("names the follow-up verb so a listener knows the surface is tappable", () => {
    expect(toastAnnouncement("Event created", { action: viewEvent })).toBe(
      "Event created — View event",
    );
  });

  it("reads the secondary line between the outcome and the verb", () => {
    expect(
      toastAnnouncement("Department updated", {
        detail: "Could not share with: a@x.com",
        action: viewEvent,
      }),
    ).toBe("Department updated — Could not share with: a@x.com — View event");
  });

  it("matches what show() announces", () => {
    const toast = resolveToast({ title: "Event created", action: viewEvent });
    expect(toast.announcement).toBe(toastAnnouncement("Event created", { action: viewEvent }));
  });
});

describe("TOAST_TONES", () => {
  it("pairs each tone's body, fill and both copy colours from the same ramp", () => {
    expect(TOAST_TONES.success).toEqual({
      body: "var(--mantine-color-brand-7)",
      text: "var(--mantine-color-white)",
      fill: "var(--mantine-color-brand-3)",
      fillText: "var(--mantine-color-brand-9)",
    });
    expect(TOAST_TONES.warning).toEqual({
      body: "var(--mantine-color-accent-6)",
      text: "var(--mantine-color-dark-8)",
      fill: "var(--mantine-color-accent-3)",
      fillText: "var(--mantine-color-dark-8)",
    });
  });
});
