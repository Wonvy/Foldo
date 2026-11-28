// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACCENT_COLOR_PRESETS,
  ACCENT_KEY,
  GRAIN_KEY,
  THEME_KEY,
  applyAccentColor,
  applyPaperGrain,
  applyTheme,
  hexToHslComponents,
  loadAccentColor,
  loadPaperGrain,
  loadTheme,
  normalizeHex,
} from "./theme";

describe("theme & appearance", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-grain");
    document.documentElement.removeAttribute("data-custom-accent");
    document.documentElement.style.cssText = "";
  });

  it("supports paper, dark, light, and system themes", () => {
    expect(loadTheme()).toBe("system");
    applyTheme("paper");
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(localStorage.getItem(THEME_KEY)).toBe("paper");
    expect(loadTheme()).toBe("paper");
  });

  it("normalizes 3-digit and 6-digit hex colors", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("0284C7")).toBe("#0284c7");
    expect(normalizeHex("not-a-hex")).toBeNull();
  });

  it("applies and clears custom accent colors with contrast-aware foreground", () => {
    expect(ACCENT_COLOR_PRESETS).toHaveLength(9);

    applyAccentColor("#0284c7");
    expect(localStorage.getItem(ACCENT_KEY)).toBe("#0284c7");
    expect(loadAccentColor()).toBe("#0284c7");
    expect(document.documentElement.dataset.customAccent).toBe("on");
    expect(document.documentElement.style.getPropertyValue("--accent")).toContain("hsl(");
    expect(document.documentElement.style.getPropertyValue("--accent-text")).toBe("hsl(0 0% 98%)");

    // Bright amber uses dark ink foreground
    const amber = hexToHslComponents("#f59e0b");
    expect(amber?.luminance).toBeGreaterThan(0.42);
    applyAccentColor("#f59e0b");
    expect(document.documentElement.style.getPropertyValue("--accent-text")).toBe("hsl(240 10% 8%)");

    // Reset to default
    applyAccentColor("");
    expect(localStorage.getItem(ACCENT_KEY)).toBeNull();
    expect(document.documentElement.dataset.customAccent).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue("--accent")).toBe("");
  });

  it("persists paper grain toggle and defaults to on", () => {
    expect(loadPaperGrain()).toBe(true);
    applyPaperGrain(false);
    expect(localStorage.getItem(GRAIN_KEY)).toBe("off");
    expect(document.documentElement.dataset.grain).toBe("off");
    expect(loadPaperGrain()).toBe(false);
  });
});
