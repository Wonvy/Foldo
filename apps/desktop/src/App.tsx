import { ArrowDownToLine, Clock, FolderTree, PictureInPicture2, Settings, Sparkles, Upload, WandSparkles } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { version } from "../package.json";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type UpdateInfo, type WatchStatus } from "./api";
import HistoryPage from "./pages/HistoryPage";
import RulesPage, { type RuleRequest } from "./pages/RulesPage";
import SettingsPage from "./pages/SettingsPage";
import TidyPage from "./pages/TidyPage";
import { StoreProvider, useStore } from "./store";
import { applyAccentColor, applyPaperGrain, applyTheme, loadAccentColor, loadPaperGrain, loadTheme, type ThemePref } from "./theme";
import { t } from "./i18n";
import { createCategoryDropRouter } from "./categoryDrop";
import StatusBar from "./components/StatusBar";
import UpdateDialog, { loadSkippedUpdateVersion } from "./components/UpdateDialog";
import { withSaveStatus } from "./saveStatus";

type Page = "tidy" | "rules" | "history" | "settings";

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

// 侧栏宽度：可拖动分隔条调整；拖到很窄时收成只有图标
const SIDE_MIN = 160;
const SIDE_MAX = 320;
const SIDE_DEFAULT = 212;
/** 拖到这个宽度以下就收起为图标。 */
const SIDE_COLLAPSE_AT = 120;
const SIDE_KEY = "shibafiler.sidebar";
type Side = { width: number; collapsed: boolean };

function loadSide(): Side {
  try {
    const v = JSON.parse(localStorage.getItem(SIDE_KEY) ?? "");
    if (typeof v?.width === "number") return { width: Math.min(SIDE_MAX, Math.max(SIDE_MIN, v.width)), collapsed: !!v.collapsed };
  } catch {
    /* 没有保存过或存储不可用 */
  }
  return { width: SIDE_DEFAULT, collapsed: false };
}

function saveSide(s: Side) {
  try {
    localStorage.setItem(SIDE_KEY, JSON.stringify(s));
  } catch {
    /* 存储不可用 */
  }
}

function Shell() {
  const { config, loadError, reload } = useStore();
  const [page, setPage] = useState<Page>("tidy");
  const [theme, setTheme] = useState<ThemePref>(loadTheme);
  const [accentColor, setAccentColor] = useState<string>(loadAccentColor);
  const [paperGrain, setPaperGrain] = useState<boolean>(loadPaperGrain);
  const [dragging, setDragging] = useState(false);
  const [dropped, setDropped] = useState<{ paths: string[]; n: number } | null>(null);
  const [rulesDrop, setRulesDrop] = useState<{ paths: string[]; n: number } | null>(null);
  const [floatOn, setFloatOn] = useState(false);
  const [side, setSide] = useState<Side>(loadSide);
  const [resizing, setResizing] = useState(false);
  const pageRef = useRef<Page>("tidy");
  pageRef.current = page;
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [advancedRequest, setAdvancedRequest] = useState(0);
  const [ruleRequest, setRuleRequest] = useState<RuleRequest | null>(null);
  const [scanRequest, setScanRequest] = useState(0);
  const [watch, setWatch] = useState<WatchStatus | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const promptedVersionRef = useRef<string | null>(null);
  const watchRef = useRef<WatchStatus | null>(null);
  watchRef.current = watch;

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => applyAccentColor(accentColor), [accentColor]);
  useEffect(() => applyPaperGrain(paperGrain), [paperGrain]);

  // 悬浮窗是否开着（关闭悬浮窗时也会同步，见下方的轮询）
  useEffect(() => {
    const check = () =>
      api
        .floatVisible()
        .then(setFloatOn)
        .catch(() => {});
    check();
    const timer = setInterval(check, 2000);
    return () => clearInterval(timer);
  }, []);

  // 启动时及定期（每 6 小时）自动检查更新；发现新版本且未被忽略时弹出更新说明窗口，经用户确认后再自动更新
  useEffect(() => {
    const check = () => {
      api
        .checkUpdate()
        .then((info) => {
          setUpdate(info);
          if (info.version && loadSkippedUpdateVersion() !== info.version && promptedVersionRef.current !== info.version) {
            promptedVersionRef.current = info.version;
            setUpdateDialogOpen(true);
          }
        })
        .catch(() => {});
    };
    check();
    const timer = setInterval(check, 6 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // 后台自动整理的状态，以及托盘发来的事件
  useEffect(() => {
    api
      .watchStatus()
      .then(setWatch)
      .catch(() => {});
    const uns: (() => void)[] = [];
    let disposed = false;
    (async () => {
      try {
        const add = (u: () => void) => (disposed ? u() : uns.push(u));
        add(await listen<WatchStatus>("watch-status", (e) => setWatch(e.payload)));
        add(await listen("config-changed", () => void reload()));
        add(
          await listen<{ path: string }>("float-new-rule", (event) => {
            setPage("rules");
            setRuleRequest({ n: Date.now(), testPath: event.payload.path });
          }),
        );
        const scanNow = () => {
          setPage("tidy");
          setScanRequest((n) => n + 1);
        };
        add(await listen("tidy-scan", scanNow));
        // 托盘里选了“自动整理”：到整理页确认（确认框由整理页顶部的模式切换显示）
        add(await listen("confirm-auto", () => setPage("tidy")));
        // 点了托盘状态或系统通知：有待确认的文件就去整理页，刚自动整理过就看历史
        add(
          await listen("open-pending", () => {
            const w = watchRef.current;
            if (!w?.pending && w?.last_batch) setPage("history");
            else scanNow();
          }),
        );
      } catch {
        /* 浏览器预览中没有事件 */
      }
    })();
    return () => {
      disposed = true;
      uns.forEach((u) => u());
    };
  }, [reload]);

  // 把文件拖进窗口：像 DropIt 一样，按规则处理这些文件
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview");
        const categoryDrop = createCategoryDropRouter();
        const un = await getCurrentWebview().onDragDropEvent((e) => {
          const p = e.payload;
          if (categoryDrop(p)) {
            setDragging(false);
            return;
          }
          if (p.type === "enter" || p.type === "over") setDragging(true);
          else if (p.type === "leave") setDragging(false);
          else if (p.type === "drop") {
            setDragging(false);
            if (p.paths.length) {
              // 在规则页拖入：用来调试规则；其他页面：按规则整理这些文件
              if (pageRef.current === "rules") {
                setRulesDrop({ paths: p.paths, n: Date.now() });
              } else {
                setPage("tidy");
                setDropped({ paths: p.paths, n: Date.now() });
              }
            }
          }
        });
        if (disposed) un();
        else unlisten = un;
      } catch {
        /* 浏览器预览中没有拖放事件 */
      }
    })();
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // 拖动分隔条
  useEffect(() => {
    if (!resizing) return;
    const move = (e: PointerEvent) => {
      const x = e.clientX;
      setSide((s) =>
        x < SIDE_COLLAPSE_AT ? { ...s, collapsed: true } : { width: Math.min(SIDE_MAX, Math.max(SIDE_MIN, x)), collapsed: false },
      );
    };
    const up = () => setResizing(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [resizing]);
  useEffect(() => {
    if (!resizing) saveSide(side);
  }, [side, resizing]);

  const ruleCount = config.rules?.length ?? 0;
  const nav: { id: Page; label: string; icon: ReactNode; count?: number | string }[] = [
    { id: "tidy", label: t("整理"), icon: <Sparkles size={17} />, count: watch?.pending || undefined },
    { id: "rules", label: t("规则"), icon: <WandSparkles size={17} />, count: ruleCount || undefined },
    { id: "history", label: t("历史"), icon: <Clock size={17} /> },
    { id: "settings", label: t("设置"), icon: <Settings size={17} />, count: update?.version ? t("新") : undefined },
  ];

  return (
    <div className={`app ${resizing ? "resizing" : ""}`}>
      <nav className={`sidebar ${side.collapsed ? "collapsed" : ""}`} style={side.collapsed ? undefined : { width: side.width }}>
        <div className="brand">
          <span className="brand-mark">
            <FolderTree size={16} />
          </span>
          <span className="label">ShibaFiler</span>
        </div>
        {nav.map((n) => (
          <button
            key={n.id}
            data-testid={`nav-${n.id}`}
            className={`nav-item ${page === n.id ? "active" : ""}`}
            onClick={() => setPage(n.id)}
            title={n.label}
          >
            {n.icon}
            <span className="label">{n.label}</span>
            {n.count !== undefined && <span className="count">{n.count}</span>}
          </button>
        ))}
        <div className="sidebar-foot">
          <button
            className={`icon-btn ${floatOn ? "active" : ""}`}
            title={floatOn ? t("关闭悬浮窗") : t("打开悬浮窗（把文件拖上去就能整理）")}
            onClick={() =>
              api
                .toggleFloat()
                .then(setFloatOn)
                .catch(() => {})
            }
          >
            <PictureInPicture2 size={16} />
          </button>
          {update?.version ? (
            <button
              type="button"
              className="sidebar-update-btn label"
              title={t("发现新版本 v{0}", [update.version])}
              onClick={() => setUpdateDialogOpen(true)}
            >
              <ArrowDownToLine size={12} />
              <span>v{update.version}</span>
            </button>
          ) : (
            <span className="muted label" style={{ fontSize: 12 }}>
              v{version}
            </span>
          )}
        </div>
      </nav>
      <div
        className={`splitter ${resizing ? "active" : ""}`}
        title={t("拖动调整宽度，双击切换图标模式")}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          setResizing(true);
        }}
        onDoubleClick={() => setSide((s) => ({ ...s, collapsed: !s.collapsed }))}
      />

      <div className="workspace-main">
        <main className="content">
          {loadError && (
            <div className="banner error" style={{ margin: 24 }}>
              {t("读取配置失败：{0}", [loadError])}
            </div>
          )}
          <div hidden={page !== "tidy"}>
            <TidyPage
              dropped={dropped}
              scanRequest={scanRequest}
              watch={watch}
              onNewRule={(folder) => {
                setPage("rules");
                setRuleRequest({ n: Date.now(), assignTo: folder });
              }}
              onEditRule={(name) => {
                setPage("rules");
                setRuleRequest({ n: Date.now(), edit: name });
              }}
            />
          </div>
          <div hidden={page !== "rules"}>
            <RulesPage
              request={ruleRequest}
              dropped={rulesDrop}
              onOpenAdvanced={() => {
                setShowAdvanced(true);
                setAdvancedRequest((n) => n + 1);
                setPage("settings");
              }}
            />
          </div>
          <div hidden={page !== "history"}>
            <HistoryPage active={page === "history"} />
          </div>
          <div hidden={page !== "settings"}>
            <SettingsPage
              update={update}
              onUpdate={setUpdate}
              onOpenUpdateDialog={() => setUpdateDialogOpen(true)}
              theme={theme}
              onTheme={(next) => {
                setTheme(next);
                void withSaveStatus(async () => {
                  applyTheme(next);
                }).catch(() => {});
              }}
              accentColor={accentColor}
              onAccentColor={(next) => {
                setAccentColor(next);
                void withSaveStatus(async () => {
                  applyAccentColor(next);
                }).catch(() => {});
              }}
              paperGrain={paperGrain}
              onPaperGrain={(next) => {
                setPaperGrain(next);
                void withSaveStatus(async () => {
                  applyPaperGrain(next);
                }).catch(() => {});
              }}
              showAdvanced={showAdvanced}
              onShowAdvanced={setShowAdvanced}
              advancedRequest={advancedRequest}
            />
          </div>
        </main>
        <StatusBar />
      </div>

      {updateDialogOpen && update?.version && <UpdateDialog update={update} onClose={() => setUpdateDialogOpen(false)} />}

      {dragging && (
        <div className="drop-overlay">
          <div className="box">
            <Upload size={28} color="var(--accent)" />
            <h2 style={{ marginTop: 10 }}>{page === "rules" ? t("松开以调试规则") : t("松开即可整理这些文件")}</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              {page === "rules" ? t("看它会被哪条规则处理，不会改动文件") : t("按你的规则给出整理建议，确认后再执行")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
