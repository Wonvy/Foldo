// 界面语言：简体中文（原文）、English、繁體中文、日本語，以及用户导出翻译后导入的自定义语言包。
//
// 界面里的文字以简体中文写在代码中，用 t("原文") 包起来；其他语言在仓库根目录的 locales/*.json 里按原文查找译文
// （与后台、命令行共用一份），
// 找不到时显示原文。原文里的 {0}、{1}… 由参数依次替换。
// 选择与自定义语言包保存在本机（localStorage）；默认跟随系统语言。切换语言后重新加载窗口，所有文字一次性换好。
// 只加载当前语言的译文（loadLocale），要在加载界面之前完成，因为有些文字在模块加载时就会翻译。

export type BuiltinLang = "zh-CN" | "en" | "zh-TW" | "ja";
export type Lang = BuiltinLang | (string & {});
export type LangPref = "system" | Lang;

export interface CustomLocalePack {
  code: string;
  name: string;
  strings: Record<string, string>;
}

export const LANGS: { value: BuiltinLang; label: string }[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "en", label: "English" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "ja", label: "日本語" },
];

export const LANG_KEY = "shibafiler.lang";
export const CUSTOM_LOCALES_KEY = "shibafiler.customLocales";

type Dict = Record<string, string>;
const LOADERS: Record<BuiltinLang, () => Promise<Dict>> = {
  "zh-CN": async () => ({}),
  en: () => import("../../../locales/en.json").then((m) => m.default),
  "zh-TW": () => import("../../../locales/zh-TW.json").then((m) => m.default),
  ja: () => import("../../../locales/ja.json").then((m) => m.default),
};

function isBuiltinLang(code: string): code is BuiltinLang {
  return LANGS.some((l) => l.value === code);
}

/** 读取已导入的自定义语言包列表。 */
export function loadCustomLocales(): CustomLocalePack[] {
  try {
    const raw = localStorage.getItem(CUSTOM_LOCALES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomLocalePack =>
        !!item &&
        typeof item.code === "string" &&
        item.code.trim().length > 0 &&
        typeof item.name === "string" &&
        item.name.trim().length > 0 &&
        !!item.strings &&
        typeof item.strings === "object" &&
        !Array.isArray(item.strings),
    );
  } catch {
    return [];
  }
}

export function saveCustomLocales(packs: CustomLocalePack[]) {
  try {
    localStorage.setItem(CUSTOM_LOCALES_KEY, JSON.stringify(packs));
  } catch {
    /* 存储不可用 */
  }
}

/** 按系统语言选一个支持的内置语言。 */
export function systemLang(): BuiltinLang {
  const list = typeof navigator !== "undefined" ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const raw of list) {
    const l = (raw ?? "").toLowerCase();
    if (l.startsWith("zh")) {
      return /hant|tw|hk|mo/.test(l) ? "zh-TW" : "zh-CN";
    }
    if (l.startsWith("ja")) return "ja";
    if (l.startsWith("en")) return "en";
  }
  return "en";
}

export function loadLangPref(): LangPref {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "system") return "system";
    if (v && (isBuiltinLang(v) || loadCustomLocales().some((c) => c.code === v))) return v;
  } catch {
    /* 存储不可用 */
  }
  return "system";
}

/** 保存语言选择并重新加载窗口。 */
export function setLangPref(pref: LangPref) {
  try {
    localStorage.setItem(LANG_KEY, pref);
  } catch {
    /* 存储不可用 */
  }
  location.reload();
}

const pref = loadLangPref();
/** 当前界面语言。 */
export const lang: Lang = pref === "system" ? systemLang() : pref;
let dict: Dict = {};

/** 加载当前语言的译文。界面模块要在它完成之后再加载。 */
export async function loadLocale(): Promise<void> {
  try {
    const custom = loadCustomLocales().find((c) => c.code === lang);
    if (custom) {
      dict = custom.strings;
      return;
    }
    dict = isBuiltinLang(lang) ? await LOADERS[lang]() : {};
  } catch {
    dict = {};
  }
}

if (typeof document !== "undefined") document.documentElement.lang = lang;

/** 构建用于导出的完整语言包（包含所有词条，方便用户翻译）。 */
export async function buildExportLocalePack(): Promise<CustomLocalePack> {
  const reference = await LOADERS.en();
  const custom = loadCustomLocales().find((c) => c.code === lang);
  const currentName = custom?.name ?? LANGS.find((l) => l.value === lang)?.label ?? lang;
  const strings: Record<string, string> = {};
  const allKeys = Array.from(new Set([...Object.keys(reference), ...Object.keys(dict)])).sort();
  for (const key of allKeys) {
    const fallback = key.endsWith("#value") ? key.slice(0, -6) : key;
    strings[key] = dict[key] ?? fallback;
  }
  return {
    code: lang,
    name: currentName,
    strings,
  };
}

/** 导出当前语言的 JSON 文件，供用户翻译后重新导入。 */
export async function exportCurrentLocale(): Promise<string> {
  const payload = await buildExportLocalePack();
  const filename = `shibafiler-lang-${payload.code}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

/** 解析用户上传的语言 JSON：同时兼容 { code, name, strings } 语言包与扁平键值字典。 */
export function parseLocalePack(text: string, fallbackName = "custom"): CustomLocalePack | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;

  if (
    typeof obj.code === "string" &&
    obj.code.trim() &&
    typeof obj.name === "string" &&
    obj.name.trim() &&
    obj.strings &&
    typeof obj.strings === "object" &&
    !Array.isArray(obj.strings)
  ) {
    const strings: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.strings as Record<string, unknown>)) {
      if (typeof v === "string") strings[k] = v;
    }
    return {
      code: obj.code.trim(),
      name: obj.name.trim(),
      strings,
    };
  }

  // 兼容扁平 JSON 词典（例如直接基于 locales/*.json 翻译的文件）
  const entries = Object.entries(obj);
  if (entries.length > 0 && entries.every(([, v]) => typeof v === "string")) {
    const stem =
      fallbackName
        .replace(/\.json$/i, "")
        .replace(/^shibafiler-lang-/i, "")
        .trim() || "custom";
    const strings: Record<string, string> = {};
    for (const [k, v] of entries) strings[k] = v as string;
    return {
      code: stem,
      name: stem,
      strings,
    };
  }

  return null;
}

/** 导入语言文件并立即切换生效。 */
export async function importLocaleFile(file: File): Promise<{ ok: boolean; pack?: CustomLocalePack }> {
  try {
    const text = await file.text();
    const pack = parseLocalePack(text, file.name);
    if (!pack) return { ok: false };
    const existing = loadCustomLocales().filter((c) => c.code !== pack.code);
    saveCustomLocales([...existing, pack]);
    try {
      localStorage.setItem(LANG_KEY, pack.code);
    } catch {
      /* 存储不可用 */
    }
    return { ok: true, pack };
  } catch {
    return { ok: false };
  }
}

/** 删除一个已导入的自定义语言包；如果当前正在使用该语言，则切回跟随系统。 */
export function removeCustomLocale(code: string): boolean {
  const next = loadCustomLocales().filter((c) => c.code !== code);
  saveCustomLocales(next);
  if (loadLangPref() === code) {
    setLangPref("system");
    return true;
  }
  return false;
}

/**
 * 翻译“取值”：和界面文字原文相同、但在其他语言里译法不同的值（如是/否字段的“是”“否”，
 * 英文是 Yes / No 而不是运算符的 Is / Is not）。译文写在 `原文#value` 下，没有时按普通文字翻译。
 */
export function tv(text: string): string {
  return dict[`${text}#value`] ?? t(text);
}

/** 翻译一段界面文字。`args` 依次替换原文里的 {0}、{1}… */
export function t(text: string, args?: (string | number)[]): string {
  let s = dict[text] ?? text;
  if (args) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[Number(i)] !== undefined ? String(args[Number(i)]) : m));
  return s;
}
