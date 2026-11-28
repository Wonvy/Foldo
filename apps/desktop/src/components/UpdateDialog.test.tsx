// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UpdateDialog, { loadSkippedUpdateVersion } from "./UpdateDialog";
import { api, type UpdateInfo } from "../api";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

const sampleUpdate: UpdateInfo = {
  current: "0.2.12",
  version: "0.2.13",
  notes: "- 新增纸张主题\n- 自动更新前显示更新说明",
  date: "2026-11-28",
  can_install: true,
};

describe("UpdateDialog", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows release notes and installs only after user confirms", async () => {
    const installSpy = vi.spyOn(api, "installUpdate").mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(<UpdateDialog update={sampleUpdate} onClose={onClose} />);

    expect(screen.getByText("发现新版本 v0.2.13")).toBeTruthy();
    expect(screen.getByText(/新增纸张主题/)).toBeTruthy();
    expect(installSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("update-confirm"));
    await waitFor(() => expect(installSpy).toHaveBeenCalledTimes(1));
  });

  it("records skipped version when user chooses to ignore it", () => {
    const onClose = vi.fn();
    render(<UpdateDialog update={sampleUpdate} onClose={onClose} />);

    fireEvent.click(screen.getByText("忽略此版本"));
    expect(loadSkippedUpdateVersion()).toBe("0.2.13");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
