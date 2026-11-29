import { describe, expect, it } from "vitest";

import {
  FEATURE_FLAGS,
  LOCKED_VARIANTS,
  isFeatureFlagKey,
  isReorderArrowsEnabled,
  isReorderDragEnabled,
  normalizeFeatureFlags,
  resolveFlagValue,
  validateFeatureFlags,
  desktopChromeFlag,
  motionProfileFlag,
} from "./featureFlags";

describe("feature flag registry", () => {
  it("every flag key maps to a declared default within its options", () => {
    for (const def of FEATURE_FLAGS) {
      expect(def.options).toContain(def.defaultValue);
    }
  });

  it("option labels cover every option", () => {
    for (const def of FEATURE_FLAGS) {
      for (const option of def.options) {
        expect((def.optionLabels as Record<string, string>)[option]).toBeTruthy();
      }
    }
  });

  it("has no duplicate keys (each must be a unique settings column)", () => {
    const keys = FEATURE_FLAGS.map((def) => def.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keeps the live flags in registry order", () => {
    expect(FEATURE_FLAGS.map((def) => def.key)).toEqual(["motionProfile", "desktopChrome"]);
  });
});

describe("LOCKED_VARIANTS", () => {
  it("holds the retired flags' winning values", () => {
    expect(LOCKED_VARIANTS).toEqual({
      pinnedTickerIndicator: "split",
      translucencyLevel: "subtle",
      reorderDrag: "drag",
      bottomNavVariant: "tight",
      wizardStepIndicator: "guided",
    });
  });
});

describe("resolveFlagValue", () => {
  it("returns a valid stored value unchanged", () => {
    expect(resolveFlagValue(motionProfileFlag, "playful")).toBe("playful");
    expect(resolveFlagValue(desktopChromeFlag, "compact")).toBe("compact");
  });

  it("falls back to the default for unknown values", () => {
    for (const unknown of ["fancy", "", 42, null, undefined, {}, "classic"]) {
      expect(resolveFlagValue(motionProfileFlag, unknown)).toBe("standard");
      // `"classic"` is the retired two-row chrome: a hand-edited row must never
      // reach the client as a layout that no longer exists.
      expect(resolveFlagValue(desktopChromeFlag, unknown)).toBe("rail");
    }
  });
});

describe("normalizeFeatureFlags", () => {
  it("resolves each registered key from the raw row", () => {
    const flags = normalizeFeatureFlags({ motionProfile: "snappy", desktopChrome: "compact" });
    expect(flags).toEqual({ motionProfile: "snappy", desktopChrome: "compact" });
  });

  it("ignores unknown keys, retired flags and the deleted saved-event flag", () => {
    const flags = normalizeFeatureFlags({
      notAFlag: "x",
      savedEventToastVariant: "toastAction",
      pinnedTickerIndicator: "badge",
      translucencyLevel: "strong",
      reorderDrag: "arrows",
      bottomNavVariant: "wide",
      wizardStepIndicator: "classic",
    });
    expect(flags).toEqual({ motionProfile: "standard", desktopChrome: "rail" });
  });
});

describe("isFeatureFlagKey", () => {
  it("accepts the live keys and rejects retired or unknown keys", () => {
    expect(isFeatureFlagKey("motionProfile")).toBe(true);
    expect(isFeatureFlagKey("desktopChrome")).toBe(true);
    expect(isFeatureFlagKey("savedEventToastVariant")).toBe(false);
    expect(isFeatureFlagKey("pinnedTickerIndicator")).toBe(false);
    expect(isFeatureFlagKey("translucencyLevel")).toBe(false);
    expect(isFeatureFlagKey("reorderDrag")).toBe(false);
    expect(isFeatureFlagKey("bottomNavVariant")).toBe(false);
    expect(isFeatureFlagKey("wizardStepIndicator")).toBe(false);
    expect(isFeatureFlagKey("notAFlag")).toBe(false);
  });
});

describe("isReorderDragEnabled", () => {
  it("is true for the drag-handle modes", () => {
    expect(isReorderDragEnabled("drag")).toBe(true);
    expect(isReorderDragEnabled("arrowsDrag")).toBe(true);
    expect(isReorderDragEnabled("arrows")).toBe(false);
    expect(isReorderDragEnabled(undefined)).toBe(false);
  });
});

describe("isReorderArrowsEnabled", () => {
  it("is true for the chevron modes", () => {
    expect(isReorderArrowsEnabled("arrows")).toBe(true);
    expect(isReorderArrowsEnabled("arrowsDrag")).toBe(true);
    expect(isReorderArrowsEnabled("drag")).toBe(false);
    expect(isReorderArrowsEnabled(undefined)).toBe(false);
  });
});

describe("validateFeatureFlags", () => {
  it("accepts values within each flag's option set", () => {
    expect(validateFeatureFlags({ motionProfile: "playful", desktopChrome: "rail" })).toEqual({});
  });

  it("flags values outside the option set", () => {
    const errors = validateFeatureFlags({ motionProfile: "fancy", desktopChrome: "classic" });
    expect(errors.motionProfile).toBeTruthy();
    expect(errors.desktopChrome).toBeTruthy();
  });
});
