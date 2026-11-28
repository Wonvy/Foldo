import { useState } from "react";
import { api, errorText, type FullscreenBehavior } from "../api";
import { Switch } from "../components/ui";
import { t } from "../i18n";
import { useFloatPreferences } from "./useFloatPreferences";

export function fullscreenOptions(): { value: FullscreenBehavior; label: string }[] {
  return [
    { value: "hide", label: t("自动隐藏") },
    { value: "unpin", label: t("临时取消置顶") },
    { value: "keep", label: t("保持原样") },
  ];
}

export default function FloatSettings() {
  const { preferences, change, pending, error } = useFloatPreferences();
  const [recovery, setRecovery] = useState<"idle" | "pending" | "done">("idle");
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const restore = async () => {
    setRecovery("pending");
    setRecoveryError(null);
    try {
      await api.restoreFloat();
      setRecovery("done");
    } catch (e) {
      setRecovery("idle");
      setRecoveryError(errorText(e));
    }
  };
  return (
    <>
      <div className="card-body row" style={{ borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}>
          <span className="text-2">{t("悬浮窗")}</span>
          <div className="muted">{t("记住开启状态，下次启动自动恢复；找回后显示在主屏幕右上角。")}</div>
        </div>
        <button className="btn sm" disabled={recovery === "pending"} onClick={() => void restore()}>
          {t("找回悬浮窗")}
        </button>
        {recovery === "done" && (
          <span className="muted" role="status">
            {t("已找回悬浮窗")}
          </span>
        )}
      </div>
      <div className="card-body row" style={{ borderTop: "1px solid var(--border)" }}>
        <span className="text-2" style={{ flex: 1 }}>
          {t("始终置顶")}
        </span>
        <Switch
          on={preferences.always_on_top}
          disabled={pending}
          label={t("始终置顶")}
          onChange={(value) => void change({ always_on_top: value })}
        />
      </div>
      <div className="card-body row" style={{ borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}>
          <label className="text-2" htmlFor="float-fullscreen">
            {t("全屏时")}
          </label>
          <div className="muted">{t("在 Windows 上，悬浮窗所在屏幕有全屏应用时生效，退出全屏后恢复。")}</div>
        </div>
        <select
          id="float-fullscreen"
          className="input"
          style={{ width: "auto" }}
          value={preferences.fullscreen}
          disabled={pending}
          onChange={(event) => void change({ fullscreen: event.target.value as FullscreenBehavior })}
        >
          {fullscreenOptions().map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {(error || recoveryError) && (
        <div className="banner error" role="alert">
          {error || recoveryError}
        </div>
      )}
    </>
  );
}
