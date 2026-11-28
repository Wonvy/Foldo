// 发现新版本时的更新说明弹窗：展示版本对比与更新内容，经用户确认后再下载并自动安装重启。
import { ArrowDownToLine, Download, ExternalLink, TriangleAlert } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { api, errorText, type UpdateInfo } from "../api";
import { t } from "../i18n";
import { Modal, Spinner } from "./ui";

const SKIPPED_VERSION_KEY = "shibafiler.update.skipped";

export function loadSkippedUpdateVersion(): string | null {
  try {
    return localStorage.getItem(SKIPPED_VERSION_KEY);
  } catch {
    return null;
  }
}

export function saveSkippedUpdateVersion(version: string) {
  try {
    localStorage.setItem(SKIPPED_VERSION_KEY, version);
  } catch {
    /* 存储不可用 */
  }
}

export default function UpdateDialog({ update, onClose }: { update: UpdateInfo; onClose: () => void }) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let un: (() => void) | undefined;
    let disposed = false;
    listen<{ downloaded: number; total: number | null }>("update-progress", (e) => {
      const { downloaded, total } = e.payload;
      setProgress(total && total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null);
    })
      .then((u) => (disposed ? u() : (un = u)))
      .catch(() => {});
    return () => {
      disposed = true;
      un?.();
    };
  }, []);

  if (!update.version) return null;
  const nextVersion = update.version;

  const handleInstall = async () => {
    setInstalling(true);
    setError(null);
    setProgress(0);
    try {
      await api.installUpdate();
    } catch (e) {
      setError(errorText(e));
      setInstalling(false);
      setProgress(null);
    }
  };

  const handleSkip = () => {
    saveSkippedUpdateVersion(nextVersion);
    onClose();
  };

  const handleOpenReleases = () => {
    api.openReleases().catch((e) => setError(errorText(e)));
  };

  return (
    <Modal
      width={500}
      icon={<ArrowDownToLine size={17} color="var(--accent)" />}
      title={t("发现新版本 v{0}", [nextVersion])}
      subtitle={update.date ? t("发布日期：{0}", [update.date]) : t("查看本次更新说明，确认后即可自动更新")}
      onClose={() => {
        if (!installing) onClose();
      }}
      footer={
        <>
          <button type="button" className="btn ghost sm" disabled={installing} onClick={handleSkip}>
            {t("忽略此版本")}
          </button>
          <span className="spacer" />
          <button type="button" className="btn ghost sm" disabled={installing} onClick={onClose}>
            {t("稍后提醒")}
          </button>
          <button type="button" className="btn sm" disabled={installing} onClick={handleOpenReleases}>
            <ExternalLink size={13} />
            {t("查看发布页")}
          </button>
          {update.can_install ? (
            <button type="button" data-testid="update-confirm" className="btn primary sm" disabled={installing} onClick={handleInstall}>
              {installing ? <Spinner size={13} /> : <Download size={13} />}
              {installing ? t("更新中…") : t("立即更新并重启")}
            </button>
          ) : (
            <button type="button" className="btn primary sm" onClick={handleOpenReleases}>
              <Download size={13} />
              {t("下载安装包")}
            </button>
          )}
        </>
      }
    >
      <div className="update-dialog-body">
        <div className="update-version-bar mono">
          <span className="muted">{t("当前版本 v{0}", [update.current])}</span>
          <span className="update-version-latest">{t("最新 v{0}", [nextVersion])}</span>
        </div>

        <div className="update-notes-box selectable">
          <div className="update-notes-label">{t("更新说明")}</div>
          <div className="update-notes-content">
            {update.notes?.trim() ? update.notes : t("本次发布包含体验改进与问题修复，详细变更可前往发布页查看。")}
          </div>
        </div>

        {installing && (
          <div className="update-progress-box">
            <div className="update-progress-head">
              <span>{progress !== null && progress >= 100 ? t("正在安装更新并重启…") : t("正在下载更新包…")}</span>
              {progress !== null && <span className="mono">{progress}%</span>}
            </div>
            <div className="update-progress-track">
              <div className="update-progress-fill" style={{ width: `${progress ?? 35}%` }} />
            </div>
          </div>
        )}

        {error && (
          <div className="banner error selectable">
            <TriangleAlert size={15} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
