import {
  LANGS,
  exportCurrentLocale,
  importLocaleFile,
  loadCustomLocales,
  loadLangPref,
  removeCustomLocale,
  setLangPref,
  systemLang,
  type CustomLocalePack,
  type LangPref,
} from "../i18n";
import {
  BookOpen,
  Check,
  CircleCheck,
  Languages,
  Code,
  Download,
  FolderOpen,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Trash2,
  TriangleAlert,
  SlidersHorizontal,
  FolderTree,
  Tags,
  Upload,
} from "lucide-react";
import { version } from "../../package.json";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { api, errorText, type UpdateInfo } from "../api";
import TidyOptions from "../components/TidyOptions";
import CategorySettings from "../components/CategorySettings";
import { Spinner, Switch } from "../components/ui";
import { useStore } from "../store";
import { ACCENT_COLOR_PRESETS, DEFAULT_ACCENT_HEX, normalizeHex, type ThemePref } from "../theme";
import { t } from "../i18n";
import { useIconSize } from "../float/useIconSize";
import FloatSettings from "../float/FloatSettings";
import { useUnsaved } from "../saveStatus";

function accentPresetLabel(id: string): string {
  switch (id) {
    case "default":
      return t("Linear 靛蓝");
    case "indigo":
      return t("深靛青");
    case "violet":
      return t("紫罗兰");
    case "sky":
      return t("晴空蓝");
    case "emerald":
      return t("青黛绿");
    case "amber":
      return t("暖金琥珀");
    case "orange":
      return t("赤陶橙");
    case "rose":
      return t("绯红");
    case "slate":
      return t("墨灰");
    default:
      return id;
  }
}

export default function SettingsPage({
  update,
  onUpdate,
  onOpenUpdateDialog,
  theme,
  onTheme,
  accentColor,
  onAccentColor,
  paperGrain,
  onPaperGrain,
  showAdvanced,
  onShowAdvanced,
  advancedRequest = 0,
}: {
  update: UpdateInfo | null;
  onUpdate: (u: UpdateInfo) => void;
  onOpenUpdateDialog: () => void;
  theme: ThemePref;
  onTheme: (t: ThemePref) => void;
  accentColor: string;
  onAccentColor: (hex: string) => void;
  paperGrain: boolean;
  onPaperGrain: (enabled: boolean) => void;
  showAdvanced: boolean;
  onShowAdvanced: (v: boolean) => void;
  advancedRequest?: number;
}) {
  const { view } = useStore();
  const iconSize = useIconSize();
  const [section, setSection] = useState(showAdvanced ? "advanced" : "general");
  const [hexInput, setHexInput] = useState(accentColor || DEFAULT_ACCENT_HEX);
  useEffect(() => {
    setHexInput(accentColor || DEFAULT_ACCENT_HEX);
  }, [accentColor]);
  useEffect(() => {
    if (showAdvanced) setSection("advanced");
  }, [showAdvanced, advancedRequest]);
  const sections = [
    { id: "general", label: t("通用"), Icon: SlidersHorizontal },
    { id: "tidy", label: t("整理"), Icon: FolderTree },
    { id: "categories", label: t("文件分类"), Icon: Tags },
    { id: "advanced", label: t("高级"), Icon: Code },
  ];
  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % sections.length
        : event.key === "ArrowLeft"
          ? (index + sections.length - 1) % sections.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? sections.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    setSection(sections[next].id);
    document.getElementById(`settings-tab-${sections[next].id}`)?.focus();
  };

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <h1>{t("设置")}</h1>
        </div>
      </div>

      <div className="settings-tabs" role="tablist" aria-label={t("设置分类")}>
        {sections.map(({ id, label, Icon }, index) => (
          <button
            key={id}
            id={`settings-tab-${id}`}
            role="tab"
            aria-selected={section === id}
            aria-controls={`settings-panel-${id}`}
            tabIndex={section === id ? 0 : -1}
            onKeyDown={(event) => tabKey(event, index)}
            onClick={() => setSection(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
            {id === "general" && update?.version && <span className="settings-update-dot" />}
          </button>
        ))}
      </div>
      <section
        className="settings-panel"
        id="settings-panel-general"
        role="tabpanel"
        aria-labelledby="settings-tab-general"
        hidden={section !== "general"}
      >
        <div className="card">
          <div className="card-head">
            <div>
              <h2>{t("外观与主题")}</h2>
              <div className="appearance-desc">{t("切换背景风格、自定义全局强调色与纸张纹理")}</div>
            </div>
          </div>
          <div className="card-body appearance-body">
            <div className="appearance-section">
              <div className="appearance-label">{t("主题")}</div>
              <div className="theme-grid">
                {(
                  [
                    { id: "dark", label: t("深色"), desc: t("深邃暗色"), Icon: Moon },
                    { id: "light", label: t("浅色"), desc: t("极简浅白"), Icon: Sun },
                    { id: "paper", label: t("纸张质感"), desc: t("温暖纸感"), Icon: BookOpen },
                    { id: "system", label: t("跟随系统"), desc: t("自动适配"), Icon: Monitor },
                  ] as const
                ).map(({ id, label, desc, Icon }) => {
                  const active = theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`theme-card ${active ? "active" : ""}`}
                      aria-pressed={active}
                      onClick={() => onTheme(id)}
                    >
                      <div className="theme-card-top">
                        <span className="theme-card-icon">
                          <Icon size={16} />
                        </span>
                        {active && <Check size={14} className="theme-card-check" />}
                      </div>
                      <div className="theme-card-title">{label}</div>
                      <div className="theme-card-desc">{desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="appearance-sep" />

            <div className="appearance-section">
              <div className="appearance-section-head">
                <div>
                  <div className="appearance-label">{t("主题强调色")}</div>
                  <div className="appearance-desc">{t("选择预设色板或自由拾取任意 HEX 颜色，实时生效")}</div>
                </div>
                {accentColor && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => {
                      onAccentColor("");
                      setHexInput(DEFAULT_ACCENT_HEX);
                    }}
                  >
                    <RotateCcw size={13} />
                    {t("恢复默认")}
                  </button>
                )}
              </div>

              <div className="accent-grid">
                {ACCENT_COLOR_PRESETS.map((preset) => {
                  const isSelected =
                    (preset.hex === "" && !accentColor) || (preset.hex !== "" && accentColor.toLowerCase() === preset.hex.toLowerCase());
                  const swatchColor = preset.hex || DEFAULT_ACCENT_HEX;
                  const label = accentPresetLabel(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`accent-pill ${isSelected ? "active" : ""}`}
                      aria-pressed={isSelected}
                      title={label}
                      onClick={() => {
                        onAccentColor(preset.hex);
                        setHexInput(preset.hex || DEFAULT_ACCENT_HEX);
                      }}
                    >
                      <span className="accent-dot" style={{ backgroundColor: swatchColor }}>
                        {isSelected && <Check size={10} strokeWidth={3} />}
                      </span>
                      <span className="ellipsis">{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="accent-custom-row">
                <label
                  className="accent-picker-swatch"
                  style={{ backgroundColor: normalizeHex(hexInput) || accentColor || DEFAULT_ACCENT_HEX }}
                  title={t("点击拾取自定义颜色")}
                >
                  <input
                    type="color"
                    aria-label={t("自定义取色器")}
                    value={normalizeHex(hexInput) || accentColor || DEFAULT_ACCENT_HEX}
                    onChange={(e) => {
                      setHexInput(e.target.value);
                      onAccentColor(e.target.value);
                    }}
                  />
                </label>
                <input
                  type="text"
                  className="input accent-hex-input"
                  value={hexInput}
                  placeholder={DEFAULT_ACCENT_HEX}
                  onChange={(e) => {
                    const v = e.target.value;
                    setHexInput(v);
                    const valid = normalizeHex(v);
                    if (valid) onAccentColor(valid);
                  }}
                />
                <span className="accent-picker-hint">{t("自定义取色器")}</span>
              </div>
            </div>

            <div className="appearance-sep" />

            <div className="grain-toggle-row">
              <div>
                <div className="appearance-label">{t("细微纸张颗粒质感")}</div>
                <div className="appearance-desc">{t("在深色、浅色与纸张主题下叠加柔和哑光纤维颗粒")}</div>
              </div>
              <Switch label={t("细微纸张颗粒质感")} on={paperGrain} onChange={onPaperGrain} />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h2>{t("通用")}</h2>
          </div>
          <LanguageSection />
          <AutostartRow />
          <FloatSettings />
          <div className="card-body row" style={{ borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
            <div style={{ flex: 1 }}>
              <span className="text-2">{t("悬浮图标大小")}</span>
              <div className="muted">{t("Ctrl + 滚轮调整大小")}</div>
            </div>
            <input
              type="range"
              min={40}
              max={112}
              step={4}
              value={iconSize.size}
              aria-label={t("悬浮图标大小")}
              onChange={(event) => iconSize.change(Number(event.target.value))}
            />
            <span className="mono">{iconSize.size} px</span>
            <button className="btn sm" onClick={() => iconSize.change(64)}>
              {t("恢复默认大小")}
            </button>
            {iconSize.error && <div className="banner error">{iconSize.error}</div>}
          </div>
        </div>
        <UpdateCard update={update} onUpdate={onUpdate} onOpenUpdateDialog={onOpenUpdateDialog} />
      </section>
      <section
        className="settings-panel"
        id="settings-panel-tidy"
        role="tabpanel"
        aria-labelledby="settings-tab-tidy"
        hidden={section !== "tidy"}
      >
        <TidyOptions />
      </section>
      <section
        className="settings-panel"
        id="settings-panel-categories"
        role="tabpanel"
        aria-labelledby="settings-tab-categories"
        hidden={section !== "categories"}
      >
        <CategorySettings />
      </section>
      <section
        className="settings-panel"
        id="settings-panel-advanced"
        role="tabpanel"
        aria-labelledby="settings-tab-advanced"
        hidden={section !== "advanced"}
      >
        <div className="card">
          <div className="card-head">
            <h2>{t("配置文件")}</h2>
            <span className="muted">{t("规则、整理文件夹和固定保留都保存在这里")}</span>
          </div>
          <div className="card-body row">
            <span className="mono ellipsis selectable" style={{ flex: 1 }}>
              {view?.display_path}
            </span>
            {view?.exists && (
              <button className="btn sm" onClick={() => api.reveal(view.path)}>
                <FolderOpen size={14} /> {t("显示")}
              </button>
            )}
            <button className="btn sm" onClick={() => onShowAdvanced(!showAdvanced)}>
              <Code size={14} /> {showAdvanced ? t("收起源码") : t("编辑源码（高级）")}
            </button>
          </div>
          {showAdvanced && <YamlEditor />}
        </div>
      </section>
    </div>
  );
}

function LanguageSection() {
  const [customLocales, setCustomLocales] = useState<CustomLocalePack[]>(loadCustomLocales);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const currentPref = loadLangPref();

  const handleExport = async () => {
    try {
      const filename = await exportCurrentLocale();
      setNotice({ ok: true, text: t("已导出语言文件：{0}", [filename]) });
    } catch (e) {
      setNotice({ ok: false, text: errorText(e) });
    }
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const res = await importLocaleFile(file);
    if (!res.ok || !res.pack) {
      setNotice({ ok: false, text: t("语言文件格式无效，请检查 JSON 结构") });
      return;
    }
    setCustomLocales(loadCustomLocales());
    setNotice({ ok: true, text: t("已导入语言包「{0}」，正在切换…", [res.pack.name]) });
    setTimeout(() => location.reload(), 250);
  };

  const handleRemove = (code: string) => {
    const reloaded = removeCustomLocale(code);
    if (!reloaded) setCustomLocales(loadCustomLocales());
  };

  return (
    <div className="card-body lang-section">
      <div className="row">
        <div style={{ flex: 1 }}>
          <div className="text-2">
            <Languages size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            {t("语言")}
          </div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            {t("导出 JSON 翻译后重新导入，即可添加任意自定义语言")}
          </div>
        </div>
        <select className="input" style={{ width: "auto" }} value={currentPref} onChange={(e) => setLangPref(e.target.value as LangPref)}>
          <option value="system">
            {t("跟随系统")}（{LANGS.find((l) => l.value === systemLang())?.label}）
          </option>
          {LANGS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
          {customLocales
            .filter((c) => !LANGS.some((l) => l.value === c.code))
            .map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
        </select>
      </div>

      <div className="row lang-actions">
        <button type="button" className="btn sm" onClick={handleExport}>
          <Download size={13} />
          {t("导出语言文件")}
        </button>
        <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>
          <Upload size={13} />
          {t("导入语言文件")}
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={handleImport} />
      </div>

      {customLocales.length > 0 && (
        <div className="lang-custom-list">
          {customLocales.map((pack) => (
            <span key={pack.code} className={`lang-custom-chip ${currentPref === pack.code ? "active" : ""}`}>
              <button type="button" className="lang-custom-select" onClick={() => setLangPref(pack.code)}>
                {pack.name}
                <span className="muted"> ({pack.code})</span>
              </button>
              <button
                type="button"
                className="icon-btn lang-custom-del"
                title={t("删除自定义语言")}
                aria-label={t("删除自定义语言")}
                onClick={() => handleRemove(pack.code)}
              >
                <Trash2 size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {notice && <div className={`banner ${notice.ok ? "info" : "error"}`}>{notice.text}</div>}
    </div>
  );
}

function UpdateCard({
  update,
  onUpdate,
  onOpenUpdateDialog,
}: {
  update: UpdateInfo | null;
  onUpdate: (u: UpdateInfo) => void;
  onOpenUpdateDialog: () => void;
}) {
  const [busy, setBusy] = useState<null | "check">(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setBusy("check");
    setError(null);
    try {
      const next = await api.checkUpdate();
      onUpdate(next);
      setChecked(true);
      if (next.version) onOpenUpdateDialog();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>{t("版本与更新")}</h2>
        <span className="muted">
          {t("当前版本")} {update?.current ?? version}
        </span>
      </div>
      <div className="card-body" style={{ display: "grid", gap: 10 }}>
        {update?.version ? (
          <>
            <div className="row">
              <Download size={16} color="var(--accent)" />
              <span style={{ flex: 1 }}>
                {t("新版本")} <b>{update.version}</b>
                {update.date && <span className="muted"> · {update.date}</span>}
              </span>
              <button className="btn sm primary" disabled={!!busy} onClick={onOpenUpdateDialog}>
                <Download size={14} />
                {t("查看更新说明并更新")}
              </button>
            </div>
            {update.notes && <div className="update-notes selectable">{update.notes}</div>}
          </>
        ) : (
          <div className="row">
            {checked && !error && <CircleCheck size={16} color="var(--ok)" />}
            <span className="text-2" style={{ flex: 1 }}>
              {checked && !error ? t("已经是最新版本") : t("从 GitHub 检查正式版，验证更新签名后安装，规则和历史都会保留")}
            </span>
            <button className="btn sm" disabled={!!busy} onClick={check}>
              {busy === "check" ? <Spinner size={14} /> : <RefreshCw size={14} />} {t("检查更新")}
            </button>
          </div>
        )}
        {error && <div className="banner error selectable">{error}</div>}
        <div className="row">
          <span className="muted" style={{ flex: 1, fontSize: 12.5 }}>
            {update?.can_install === false
              ? t("当前安装方式需手动安装新版；Linux AppImage 支持应用内更新。")
              : t("启动时自动检查正式发布版本，弹出更新说明并经你确认后再下载安装。")}
          </span>
          {update?.version && (
            <button className="btn sm" disabled={!!busy} onClick={check}>
              <RefreshCw size={14} />
              {t("检查更新")}
            </button>
          )}
          <button className="btn ghost sm" disabled={!!busy} onClick={() => api.openReleases().catch((e) => setError(errorText(e)))}>
            GitHub Releases
          </button>
        </div>
      </div>
    </div>
  );
}

function AutostartRow() {
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .autostartEnabled()
      .then(setOn)
      .catch(() => setOn(null));
  }, []);
  const mac = navigator.userAgent.includes("Mac");
  return (
    <div className="card-body row" style={{ borderTop: "1px solid var(--border)" }}>
      <div style={{ flex: 1 }}>
        <div className="text-2">{t("开机时启动")}</div>
        <div className="muted" style={{ fontSize: 12.5 }}>
          {error ??
            t("只在{0}显示；关掉窗口后 ShibaFiler 也会留在{1}里继续自动整理", [
              mac ? t("菜单栏") : t("托盘"),
              mac ? t("菜单栏") : t("托盘"),
            ])}
        </div>
      </div>
      <Switch
        label={t("开机时启动")}
        on={!!on}
        disabled={on === null}
        onChange={(v) =>
          api
            .setAutostart(v)
            .then(setOn)
            .catch((e) => setError(errorText(e)))
        }
      />
    </div>
  );
}

function YamlEditor() {
  const { setView } = useStore();
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useUnsaved("yaml", text !== saved);

  useEffect(() => {
    api.getYaml().then((yaml) => {
      setText(yaml);
      setSaved(yaml);
    });
  }, []);

  const save = async () => {
    setMsg(null);
    try {
      setView(await api.saveYaml(text));
      setSaved(text);
      setMsg({ ok: true, text: t("已保存") });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart: s, selectionEnd: end } = el;
      setText(text.slice(0, s) + "  " + text.slice(end));
      requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
    }
  };

  return (
    <div style={{ borderTop: "1px solid var(--border)" }}>
      <div className="banner warn" style={{ margin: 12 }}>
        <TriangleAlert size={16} />
        {t("直接编辑 YAML 适合熟悉格式的用户。只有通过校验才会保存；在界面里再次修改规则时，手写的注释会被整理掉。")}
      </div>
      <textarea
        className="editor selectable"
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="row" style={{ padding: "10px 16px", borderTop: "1px solid var(--border)" }}>
        {msg && (
          <span style={{ color: msg.ok ? "var(--ok)" : "var(--danger)", flex: 1 }} className="selectable">
            {msg.text}
          </span>
        )}
        <span className="spacer" />
        <button className="btn sm" disabled={text === saved} onClick={() => setText(saved)}>
          {t("放弃修改")}
        </button>
        <button className="btn sm primary" disabled={text === saved} onClick={save}>
          {t("保存（⌘S / Ctrl+S）")}
        </button>
      </div>
    </div>
  );
}
