import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, errorText, type FloatPreferences } from "../api";

export function useFloatPreferences() {
  const [preferences, setPreferences] = useState<FloatPreferences>({ enabled: false, always_on_top: true, fullscreen: "hide" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    // Subscribe before reading so a change from the other window is never missed.
    void listen<FloatPreferences>("float-preferences-changed", ({ payload }) => {
      if (active) {
        ++revision.current;
        setPreferences(payload);
      }
    })
      .then(async (un) => {
        if (!active) return un();
        unlisten = un;
        const initial = revision.current;
        const value = await api.floatPreferences();
        if (active && revision.current === initial) setPreferences(value);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const change = async (patch: Partial<Pick<FloatPreferences, "always_on_top" | "fullscreen">>) => {
    const request = ++revision.current;
    setPending(true);
    setError(null);
    try {
      const value = await api.floatPreferences(patch);
      if (revision.current === request) setPreferences(value);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  };
  return { preferences, change, pending, error };
}
