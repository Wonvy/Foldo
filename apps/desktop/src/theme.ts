// 主题（跟随系统 / 深色 / 浅色 / 纸张质感）、主题强调色与纸张颗粒质感。
// 选择保存在本机（localStorage），读写失败时退回默认值。
import { getCurrentWindow } from "@tauri-apps/api/window";

export type ThemePref = "system" | "dark" | "light" | "paper";

export interface AccentColorPreset {
  id: string;
  label: string;
  hex: string; // 空字符串表示使用当前主题默认的 Linear 靛蓝
}

export const DEFAULT_ACCENT_HEX = "#5e6ad2";

export const ACCENT_COLOR_PRESETS: AccentColorPreset[] = [
  { id: "default", label: "Linear 靛蓝", hex: "" },
  { id: "indigo", label: "深靛青", hex: "#4f46e5" },
  { id: "violet", label: "紫罗兰", hex: "#7c3aed" },
  { id: "sky", label: "晴空蓝", hex: "#0284c7" },
  { id: "emerald", label: "青黛绿", hex: "#059669" },
  { id: "amber", label: "暖金琥珀", hex: "#f59e0b" },
  { id: "orange", label: "赤陶橙", hex: "#ea580c" },
  { id: "rose", label: "绯红", hex: "#e11d48" },
  { id: "slate", label: "墨灰", hex: "#52525b" },
];

export const THEME_KEY = "shibafiler.theme";
export const ACCENT_KEY = "shibafiler.accent";
export const GRAIN_KEY = "shibafiler.grain";

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const raw = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return (
      "#" +
      raw
        .split("")
        .map((ch) => ch + ch)
        .join("")
        .toLowerCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return "#" + raw.toLowerCase();
  }
  return null;
}

export function hexToHslComponents(hex: string): {
  h: number;
  s: number;
  l: number;
  luminance: number;
} | null {
  const normalized = normalizeHex(hex);
  if (!normalized) return null;

  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }

  // WCAG 相对亮度，用于自动决定强调色上的前景色（白字或深墨字）
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
    luminance,
  };
}

export function loadTheme(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark" || v === "paper" || v === "system") return v;
  } catch {
    /* 存储不可用 */
  }
  return "system";
}

export function applyTheme(pref: ThemePref, persist = true) {
  document.documentElement.dataset.theme = pref;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, pref);
    } catch {
      /* 存储不可用 */
    }
  }
  // 同步原生窗口（标题栏）的明暗；纸张主题属于浅色系；不在 Tauri 中运行时忽略
  try {
    const nativeTheme = pref === "system" ? null : pref === "paper" ? "light" : pref;
    void getCurrentWindow()
      .setTheme(nativeTheme)
      .catch(() => {});
  } catch {
    /* 浏览器预览 */
  }
}

export function loadAccentColor(): string {
  try {
    const v = localStorage.getItem(ACCENT_KEY);
    return v ? (normalizeHex(v) ?? "") : "";
  } catch {
    /* 存储不可用 */
  }
  return "";
}

export function applyAccentColor(accentHex?: string, persist = true) {
  const root = document.documentElement;
  const normalized = accentHex ? normalizeHex(accentHex) : null;

  if (persist) {
    try {
      if (normalized) localStorage.setItem(ACCENT_KEY, normalized);
      else localStorage.removeItem(ACCENT_KEY);
    } catch {
      /* 存储不可用 */
    }
  }

  const parsed = normalized ? hexToHslComponents(normalized) : null;
  if (!parsed) {
    root.removeAttribute("data-custom-accent");
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-hover");
    root.style.removeProperty("--accent-soft");
    root.style.removeProperty("--accent-text");
    return;
  }

  const hsl = `${parsed.h} ${parsed.s}% ${parsed.l}%`;
  const hoverL = parsed.l > 48 ? Math.max(10, parsed.l - 6) : Math.min(92, parsed.l + 7);
  const hoverHsl = `${parsed.h} ${parsed.s}% ${hoverL}%`;
  const foreground = parsed.luminance > 0.42 ? "hsl(240 10% 8%)" : "hsl(0 0% 98%)";

  root.setAttribute("data-custom-accent", "on");
  root.style.setProperty("--accent", `hsl(${hsl})`);
  root.style.setProperty("--accent-hover", `hsl(${hoverHsl})`);
  root.style.setProperty("--accent-soft", `hsl(${hsl} / 0.14)`);
  root.style.setProperty("--accent-text", foreground);
}

export function loadPaperGrain(): boolean {
  try {
    const v = localStorage.getItem(GRAIN_KEY);
    if (v === "off") return false;
    if (v === "on") return true;
  } catch {
    /* 存储不可用 */
  }
  return true;
}

export function applyPaperGrain(enabled: boolean, persist = true) {
  document.documentElement.dataset.grain = enabled ? "on" : "off";
  if (persist) {
    try {
      localStorage.setItem(GRAIN_KEY, enabled ? "on" : "off");
    } catch {
      /* 存储不可用 */
    }
  }
}

export function initAppearance() {
  applyTheme(loadTheme(), false);
  applyAccentColor(loadAccentColor(), false);
  applyPaperGrain(loadPaperGrain(), false);
}

export function syncAppearanceFromStorage(e: StorageEvent) {
  if (e.key === THEME_KEY) applyTheme(loadTheme(), false);
  else if (e.key === ACCENT_KEY) applyAccentColor(loadAccentColor(), false);
  else if (e.key === GRAIN_KEY) applyPaperGrain(loadPaperGrain(), false);
}
