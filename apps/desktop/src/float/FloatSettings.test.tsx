// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloatPreferences } from "../api";
import FloatSettings from "./FloatSettings";

const mocks = vi.hoisted(() => ({
  preferences: vi.fn(),
  restore: vi.fn(),
  changed: undefined as undefined | ((event: { payload: FloatPreferences }) => void),
}));
vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  api: { floatPreferences: mocks.preferences, restoreFloat: mocks.restore },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_name: string, callback: typeof mocks.changed) => {
    mocks.changed = callback;
    return () => {};
  },
}));
const saved: FloatPreferences = { enabled: true, always_on_top: false, fullscreen: "unpin" };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.preferences.mockImplementation(async (patch) => ({ ...saved, ...patch }));
  mocks.restore.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("悬浮窗设置", () => {
  it("加载已保存的选择，修改全屏行为不会覆盖手动取消置顶", async () => {
    render(<FloatSettings />);
    const select = screen.getByRole("combobox", { name: "全屏时" }) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("unpin"));
    expect(screen.getByRole("switch", { name: "始终置顶" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.change(select, { target: { value: "hide" } });
    await waitFor(() => expect(mocks.preferences).toHaveBeenLastCalledWith({ fullscreen: "hide" }));
    expect(screen.getByRole("switch", { name: "始终置顶" }).getAttribute("aria-checked")).toBe("false");
  });

  it("找回现有窗口，失败时显示原因，成功后显示确认", async () => {
    mocks.restore.mockRejectedValueOnce("无法恢复窗口");
    render(<FloatSettings />);
    fireEvent.click(screen.getByRole("button", { name: "找回悬浮窗" }));
    expect((await screen.findByRole("alert")).textContent).toBe("无法恢复窗口");
    fireEvent.click(screen.getByRole("button", { name: "找回悬浮窗" }));
    expect((await screen.findByRole("status")).textContent).toBe("已找回悬浮窗");
    expect(mocks.restore).toHaveBeenCalledTimes(2);
  });

  it("跨窗口的新设置不会被较慢的初始读取覆盖", async () => {
    let resolve!: (value: FloatPreferences) => void;
    mocks.preferences.mockReturnValueOnce(
      new Promise<FloatPreferences>((done) => {
        resolve = done;
      }),
    );
    render(<FloatSettings />);
    await waitFor(() => expect(mocks.preferences).toHaveBeenCalled());
    await act(async () => mocks.changed?.({ payload: { ...saved, fullscreen: "keep" } }));
    await act(async () => resolve(saved));
    expect((screen.getByRole("combobox", { name: "全屏时" }) as HTMLSelectElement).value).toBe("keep");
  });

  it("保存失败时保留原设置并显示错误", async () => {
    render(<FloatSettings />);
    const select = screen.getByRole("combobox", { name: "全屏时" }) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("unpin"));
    mocks.preferences.mockRejectedValueOnce("设置写入失败");
    fireEvent.change(select, { target: { value: "hide" } });
    expect((await screen.findByRole("alert")).textContent).toBe("设置写入失败");
    expect(select.value).toBe("unpin");
  });
});
