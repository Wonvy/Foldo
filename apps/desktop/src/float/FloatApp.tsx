// 悬浮窗（类似 DropIt）：置顶的小图标，把文件拖上去就按规则给出整理方案，确认后执行，可撤销。
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { emitTo, listen } from "@tauri-apps/api/event";
import { AppWindow, CircleCheck, File, Folder, FolderTree, ListX, Plus, RotateCcw, TriangleAlert, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { api, errorText, type ExecView, type PlanView } from "../api";
import { Spinner } from "../components/ui";
import { t } from "../i18n";
import FileList, { ViewSwitcher } from "./FileList";
import { useIconSize } from "./useIconSize";
import { useFloatPreferences } from "./useFloatPreferences";
import { fullscreenOptions } from "./FloatSettings";
import { loadView, mergePaths, pathKey, toItems, type View } from "./items";

type Phase = "idle" | "busy" | "plan" | "done";

const EXPANDED: [number, number] = [340, 380];
const RESIZE_EDGES = ["North", "South", "East", "West", "NorthEast", "NorthWest", "SouthEast", "SouthWest"] as const;

export default function FloatApp() {
  const iconSize = useIconSize();
  const behavior = useFloatPreferences();
  const lastExpanded = useRef<boolean | undefined>(undefined);
  const [hover, setHover] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [result, setResult] = useState<ExecView | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const [running, setRunning] = useState(false);
  const [dropMode, setDropMode] = useState<"all" | "file" | "folder">("all");
  const modeRef = useRef(dropMode);
  const lastWheel = useRef(0);
  const modeLabel = dropMode === "file" ? t("仅文件") : dropMode === "folder" ? t("仅文件夹") : t("全部文件和文件夹");
  const ModeIcon = dropMode === "file" ? File : dropMode === "folder" ? Folder : FolderTree;
  // 拖入后取消勾选的（不整理）和从列表里移除的
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [view, setView] = useState<View>(loadView);
  const collapseTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pathsRef = useRef<string[]>([]);
  const dragPathsRef = useRef<string[]>([]);
  const queuedPathsRef = useRef<string[]>([]);
  const [queuedCount, setQueuedCount] = useState(0);
  const scanId = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const runningRef = useRef(running);
  runningRef.current = running;

  const expanded = phase !== "idle";
  useEffect(() => {
    if (behavior.error) {
      setError(behavior.error);
      setPhase((phase) => (phase === "idle" ? "plan" : phase));
    }
  }, [behavior.error]);
  useEffect(() => {
    const preventZoom = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest(".float-target")) event.preventDefault();
    };
    window.addEventListener("wheel", preventZoom, { passive: false, capture: true });
    return () => window.removeEventListener("wheel", preventZoom, true);
  }, []);
  useEffect(() => {
    if (expanded && lastExpanded.current === true) return;
    lastExpanded.current = expanded;
    const size: [number, number] = expanded ? EXPANDED : [iconSize.size + 20, iconSize.size + 20];
    void api.floatResize(...size).catch(() => {});
  }, [expanded, iconSize.size]);

  const scan = async (paths: string[]) => {
    const request = ++scanId.current;
    clearTimeout(collapseTimer.current);
    phaseRef.current = "busy";
    setPhase("busy");
    setPlan(null);
    setError(null);
    setResult(null);
    setUndone(false);
    try {
      const next = await (modeRef.current === "all" ? api.scanPaths(paths) : api.scanPaths(paths, modeRef.current));
      if (request !== scanId.current) return;
      if (next.accepted_paths) pathsRef.current = next.accepted_paths;
      setPlan(next);
      setPhase("plan");
    } catch (e) {
      if (request !== scanId.current) return;
      setError(errorText(e));
      setPhase("plan");
    }
  };

  const handle = async (paths: string[]) => {
    if (!paths.length) return;
    if (runningRef.current) {
      queuedPathsRef.current = mergePaths(queuedPathsRef.current, paths);
      setQueuedCount(queuedPathsRef.current.length);
      return;
    }
    if (phaseRef.current === "done" || result) {
      pathsRef.current = [];
      setUnchecked(new Set());
      setRemoved(new Set());
    }
    pathsRef.current = mergePaths(pathsRef.current, paths);
    // Explicitly dropping a removed file adds it back.
    setRemoved((previous) => new Set([...previous].filter((key) => !paths.some((path) => pathKey(path) === key))));
    await scan(pathsRef.current);
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;
  const rescanRef = useRef(() => {});
  rescanRef.current = () => {
    if (pathsRef.current.length && !runningRef.current && !resultRef.current) void scan(pathsRef.current);
  };

  const clear = () => {
    if (runningRef.current) return;
    ++scanId.current;
    clearTimeout(collapseTimer.current);
    pathsRef.current = [];
    queuedPathsRef.current = [];
    setQueuedCount(0);
    setPlan(null);
    setResult(null);
    setUnchecked(new Set());
    setRemoved(new Set());
    setError(null);
    setPhase("plan");
  };

  const changeView = (next: View) => {
    setView(next);
    try {
      localStorage.setItem("shibafiler.float.view", next);
    } catch {
      /* Storage is optional. */
    }
  };

  // 拖放
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const un = await getCurrentWindow().onDragDropEvent((e) => {
          if (disposed) return;
          const p = e.payload;
          if (p.type === "enter") {
            dragPathsRef.current = p.paths;
            setHover(true);
          } else if (p.type === "over") setHover(true);
          else if (p.type === "leave") {
            dragPathsRef.current = [];
            setHover(false);
          } else if (p.type === "drop") {
            setHover(false);
            // Recover an empty drop payload from this drag's enter event.
            // Never scan on enter/leave: a canceled drag must not add files.
            const paths = p.paths.length ? p.paths : dragPathsRef.current;
            dragPathsRef.current = [];
            if (paths.length) void handleRef.current(paths);
            else {
              setError(t("未能读取拖入的文件，请重新拖入或点击添加文件"));
              if (phaseRef.current === "idle") setPhase(resultRef.current ? "done" : "plan");
            }
          }
        });
        if (disposed) un();
        else unlisten = un;
      } catch (e) {
        if (!disposed) setError(t("无法接收拖入文件，请使用添加文件按钮：{0}", [errorText(e)]));
      }
    })();
    return () => {
      disposed = true;
      dragPathsRef.current = [];
      unlisten?.();
      ++scanId.current;
      clearTimeout(collapseTimer.current);
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen("config-changed", () => rescanRef.current())
      .then((un) => (disposed ? un() : (unlisten = un)))
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const items = useMemo(() => toItems(plan).filter((item) => !removed.has(pathKey(item.path))), [plan, removed]);
  const skipped = (plan?.skipped ?? []).filter((s) => !removed.has(pathKey(s.path)));
  const chosen = items.filter((i) => !unchecked.has(pathKey(i.path)));

  const toggle = (paths: string[], on: boolean) =>
    setUnchecked((s) => {
      const n = new Set(s);
      for (const path of paths)
        if (on) n.delete(pathKey(path));
        else n.add(pathKey(path));
      return n;
    });
  const remove = (paths: string[]) => {
    const keys = new Set(paths.map(pathKey));
    pathsRef.current = pathsRef.current.filter((path) => !keys.has(pathKey(path)));
    setRemoved((s) => new Set([...s, ...keys]));
  };

  const newRule = async (path: string) => {
    try {
      await api.showMain();
      await emitTo("main", "float-new-rule", { path });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const close = () => {
    void api.toggleFloat().catch((e) => setError(errorText(e)));
  };

  // 条目的右键菜单
  const itemMenu = async (e: MouseEvent, path: string, group?: number, noMatch?: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const entries = [];
      if (group !== undefined)
        entries.push(
          await CheckMenuItem.new({
            text: t("整理这个文件"),
            checked: !unchecked.has(pathKey(path)),
            action: () => toggle([path], unchecked.has(pathKey(path))),
          }),
        );
      if (noMatch) entries.push(await MenuItem.new({ text: t("添加规则"), action: () => void newRule(path) }));
      entries.push(
        await MenuItem.new({ text: t("从列表中移除"), action: () => remove([path]) }),
        await MenuItem.new({ text: t("在文件管理器中显示"), action: () => void api.reveal(path) }),
      );
      await (await Menu.new({ items: entries })).popup();
    } catch {
      /* 浏览器预览中没有原生菜单 */
    }
  };
  const drainQueue = async (failure?: string) => {
    runningRef.current = false;
    setRunning(false);
    const queued = queuedPathsRef.current;
    queuedPathsRef.current = [];
    setQueuedCount(0);
    if (queued.length) await handleRef.current(queued);
    if (failure) setError(failure);
  };

  const execute = async () => {
    if (!plan || !chosen.length || runningRef.current || phase !== "plan") return;
    runningRef.current = true;
    setRunning(true);
    let failure: string | undefined;
    try {
      const r = await api.executePlan(
        plan.plan_id,
        chosen.map((i) => i.group),
      );
      setResult(r);
      phaseRef.current = "done";
      setPhase("done");
      collapseTimer.current = setTimeout(() => setPhase("idle"), 10000);
    } catch (e) {
      failure = errorText(e);
    } finally {
      await drainQueue(failure);
    }
  };

  const undo = async () => {
    if (!result || runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    clearTimeout(collapseTimer.current);
    let failure: string | undefined;
    try {
      await api.undo(result.batch_id);
      setUndone(true);
      phaseRef.current = "done";
      setPhase("done");
      collapseTimer.current = setTimeout(() => setPhase("idle"), 4000);
    } catch (e) {
      failure = errorText(e);
    } finally {
      await drainQueue(failure);
    }
  };

  const pickAndHandle = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const r = await open({ multiple: true, directory: false, title: t("选择要整理的文件") });
      const paths = Array.isArray(r) ? r : typeof r === "string" ? [r] : [];
      if (paths.length) await handle(paths);
    } catch (e) {
      setError(errorText(e));
    }
  };

  // 右键菜单（系统原生菜单，收起时窗口很小也能完整显示）
  const openMenu = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const canUndo = !!result && result.done > 0 && !undone;
    try {
      const sep = () => PredefinedMenuItem.new({ item: "Separator" });
      const config = await api
        .getConfig()
        .then((view) => view.config)
        .catch(() => null);
      const current = config?.profile ?? t("默认方案");
      const names = [...new Set([current, ...(config?.profiles ?? []).map((profile) => profile.name)])];
      const profiles = await Submenu.new({
        text: t("切换方案"),
        items: await Promise.all(
          names.map((name) =>
            CheckMenuItem.new({
              text: name,
              checked: name === current,
              enabled: !running && name !== current,
              action: () => {
                if (runningRef.current) return;
                void api.switchProfile(name).catch((e) => {
                  setError(errorText(e));
                  setPhase(resultRef.current ? "done" : "plan");
                });
              },
            }),
          ),
        ),
      });
      const menu = await Menu.new({
        items: [
          profiles,
          await sep(),
          await MenuItem.new({ text: t("打开主窗口"), action: () => void api.showMain() }),
          await MenuItem.new({ text: t("选择文件整理…"), action: () => void pickAndHandle() }),
          await MenuItem.new({ text: t("撤销上次整理"), enabled: canUndo, action: () => void undo() }),
          await sep(),
          await MenuItem.new({
            text: expanded ? t("收起面板") : t("展开面板"),
            enabled: !running,
            action: () => setPhase(expanded ? "idle" : result ? "done" : "plan"),
          }),
          await CheckMenuItem.new({
            text: t("始终置顶"),
            checked: behavior.preferences.always_on_top,
            enabled: !behavior.pending,
            action: () => void behavior.change({ always_on_top: !behavior.preferences.always_on_top }),
          }),
          await Submenu.new({
            text: t("全屏时"),
            items: await Promise.all(
              fullscreenOptions().map(({ value, label }) =>
                CheckMenuItem.new({
                  text: label,
                  checked: behavior.preferences.fullscreen === value,
                  enabled: !behavior.pending,
                  action: () => void behavior.change({ fullscreen: value }),
                }),
              ),
            ),
          }),
          await sep(),
          await MenuItem.new({ text: t("清空列表"), enabled: !running, action: clear }),
          await MenuItem.new({ text: t("关闭悬浮窗"), action: close }),
        ],
      });
      await menu.popup();
    } catch {
      /* 浏览器预览中没有原生菜单 */
    }
  };

  const drag = (e: MouseEvent) => {
    if ((e.target as Element).closest("button, input, select, a")) return;
    e.stopPropagation();
    if (e.button === 0 && e.detail === 1)
      void getCurrentWindow()
        .startDragging()
        .catch(() => {});
  };

  const target = (small: boolean) => (
    <div
      className={`float-target mode-${dropMode} ${small ? "small" : ""} ${hover ? "hover" : ""}`}
      aria-label={modeLabel}
      style={small ? undefined : { width: iconSize.size, height: iconSize.size }}
      onWheel={(event) => {
        event.stopPropagation();
        const now = Date.now();
        if (!event.deltaY || now - lastWheel.current < 100) return;
        if (event.ctrlKey) {
          lastWheel.current = now;
          iconSize.change(iconSize.size + (event.deltaY < 0 ? 4 : -4));
          return;
        }
        if (runningRef.current || now - lastWheel.current < 200) return;
        lastWheel.current = now;
        const modes = ["all", "file", "folder"] as const;
        const next = modes[(modes.indexOf(modeRef.current) + (event.deltaY > 0 ? 1 : 2)) % 3];
        modeRef.current = next;
        setDropMode(next);
        if (pathsRef.current.length && !resultRef.current) void scan(pathsRef.current);
      }}
      onMouseDown={drag}
      onDoubleClick={() => void api.showMain()}
      onContextMenu={openMenu}
      title={`${modeLabel} · ${t("滚轮切换接收类型")}\n${t("Ctrl + 滚轮调整大小")}\n${t("把文件拖到这里整理 · 双击打开主窗口 · 右键更多操作")}`}
    >
      <ModeIcon size={small ? 16 : Math.round(iconSize.size * 0.41)} />
    </div>
  );

  if (!expanded) return <div className="float-root">{target(false)}</div>;

  return (
    <div className={`float-panel ${hover ? "hover" : ""}`} onContextMenu={openMenu}>
      {RESIZE_EDGES.map((direction) => (
        <div
          key={direction}
          className={`float-resize ${direction}`}
          aria-hidden="true"
          title={direction === "SouthEast" ? t("调整窗口大小") : undefined}
          onMouseDown={(event) => {
            event.stopPropagation();
            if (event.button === 0)
              void getCurrentWindow()
                .startResizeDragging(direction)
                .catch((e) => setError(errorText(e)));
          }}
        >
          {direction === "SouthEast" && (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M5 13 13 5M10 13l3-3" />
            </svg>
          )}
        </div>
      ))}
      <div className="float-head" onMouseDown={drag}>
        {target(true)}
        <strong className="ellipsis">
          {phase === "busy"
            ? t("正在分析…")
            : phase === "done"
              ? undone
                ? t("已撤销")
                : t("已整理 {0} 项", [result?.done ?? 0])
              : t("{0} 个文件可以整理", [items.length])}
        </strong>
        <span className="spacer" />
        <button className="icon-btn" title={t("打开主窗口")} onClick={() => void api.showMain()}>
          <AppWindow size={15} />
        </button>
        <button
          className="icon-btn"
          title={t("收起面板")}
          onClick={() => {
            clearTimeout(collapseTimer.current);
            setPhase("idle");
          }}
        >
          <X size={15} />
        </button>
      </div>

      <div className={`float-drop-hint ${hover ? "active" : ""}`}>
        <Upload size={13} />
        <span>
          {modeLabel} · {hover ? t("松开即可添加文件") : t("可继续拖入文件或文件夹")}
        </span>
        <button className="icon-btn" title={t("添加文件")} disabled={running} onClick={() => void pickAndHandle()}>
          <Plus size={15} />
        </button>
      </div>

      <div className="float-body">
        {queuedCount > 0 && <div className="banner">{t("已接收 {0} 个新文件，当前整理完成后显示", [queuedCount])}</div>}
        {phase === "busy" && (
          <div className="float-center muted">
            <Spinner size={20} />
          </div>
        )}
        {error && (
          <div className="banner error">
            <TriangleAlert size={15} />
            <span>{error}</span>
          </div>
        )}
        {phase === "plan" &&
          plan?.warnings.map((warning, index) => (
            <div key={index} className="banner warn">
              <TriangleAlert size={14} />
              {warning}
            </div>
          ))}
        {phase === "plan" && (items.length > 0 || skipped.length > 0) && (
          <FileList
            items={items}
            skipped={skipped}
            excluded={unchecked}
            view={view}
            onToggle={toggle}
            onRemove={remove}
            onMenu={itemMenu}
            onNewRule={(path) => void newRule(path)}
          />
        )}
        {phase === "plan" && !items.length && !skipped.length && (
          <div className="float-center float-empty">
            <Upload size={28} />
            <span>{t("拖入文件或文件夹")}</span>
            <button className="btn sm" onClick={() => void pickAndHandle()}>
              <Plus size={14} />
              {t("添加文件")}
            </button>
          </div>
        )}
        {phase === "done" && result && (
          <div className="float-center">
            <CircleCheck size={30} color="var(--ok)" />
            <div className="muted" style={{ fontSize: 12.5 }}>
              {undone
                ? t("文件已放回原处")
                : [
                    result.skipped.length && t("跳过 {0} 项", [result.skipped.length]),
                    result.failed.length && t("失败 {0} 项", [result.failed.length]),
                  ]
                    .filter(Boolean)
                    .join(t("，")) || t("全部完成")}
            </div>
          </div>
        )}
      </div>

      <div className="float-view-bar">
        <ViewSwitcher view={view} onView={changeView} />
      </div>
      <div className="float-foot">
        {(phase === "plan" || phase === "busy") && (
          <button
            className="btn primary"
            style={{ flex: 1 }}
            disabled={chosen.length === 0 || running || phase === "busy"}
            onClick={execute}
          >
            {running ? <Spinner size={14} /> : null}
            {chosen.length ? t("整理 {0} 个文件", [chosen.length]) : items.length ? t("没有勾选要整理的文件") : t("没有可整理的文件")}
          </button>
        )}
        {phase === "done" && !undone && result && result.done > 0 && (
          <button className="btn" style={{ flex: 1 }} onClick={undo} disabled={running}>
            <RotateCcw size={14} /> {t("撤销")}
          </button>
        )}
        <button className="icon-btn float-clear" title={t("清空列表")} disabled={running} onClick={clear}>
          <ListX size={18} />
        </button>
      </div>
    </div>
  );
}
