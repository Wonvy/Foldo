//! User intent is persisted separately from temporary fullscreen suppression.
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::Mutex, time::Duration};
use tauri::{Emitter, Manager};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FullscreenBehavior {
    #[default]
    Hide,
    Unpin,
    Keep,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default)]
pub struct Preferences {
    pub enabled: bool,
    pub always_on_top: bool,
    pub fullscreen: FullscreenBehavior,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            enabled: false,
            always_on_top: true,
            fullscreen: FullscreenBehavior::Hide,
        }
    }
}

#[derive(Debug, PartialEq)]
pub(super) struct Presentation {
    pub hidden: bool,
    pub on_top: bool,
}

impl Preferences {
    pub(super) fn presentation(self, fullscreen: bool) -> Presentation {
        Presentation {
            hidden: !self.enabled || (fullscreen && self.fullscreen == FullscreenBehavior::Hide),
            on_top: self.always_on_top
                && !(fullscreen && self.fullscreen != FullscreenBehavior::Keep),
        }
    }
}

pub struct State(Mutex<Preferences>);

fn read_preferences(dir: &Path) -> Preferences {
    std::fs::read(dir.join("float-preferences.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        // Older versions only saved geometry. Restore an existing user's float once;
        // an explicitly saved enabled=false always wins on subsequent launches.
        .unwrap_or(Preferences {
            enabled: dir.join("float-position.json").exists(),
            ..Preferences::default()
        })
}

impl Default for State {
    fn default() -> Self {
        Self(Mutex::new(read_preferences(
            &shibafiler_core::paths::default_data_dir(),
        )))
    }
}

pub fn preferences(app: &tauri::AppHandle) -> Preferences {
    *app.state::<State>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn update(
    app: &tauri::AppHandle,
    change: impl FnOnce(&mut Preferences),
) -> Result<Preferences, String> {
    let state = app.state::<State>();
    let mut saved = state.0.lock().map_err(|e| e.to_string())?;
    let mut next = *saved;
    change(&mut next);
    let dir = shibafiler_core::paths::default_data_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec(&next).map_err(|e| e.to_string())?;
    let temporary = dir.join("float-preferences.json.tmp");
    std::fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, dir.join("float-preferences.json")).map_err(|e| e.to_string())?;
    *saved = next;
    drop(saved);
    let _ = app.emit("float-preferences-changed", next);
    Ok(next)
}

pub fn set_enabled(app: &tauri::AppHandle, enabled: bool) -> Result<(), String> {
    update(app, |p| p.enabled = enabled).map(|_| ())
}

#[tauri::command]
pub async fn float_preferences(
    app: tauri::AppHandle,
    always_on_top: Option<bool>,
    fullscreen: Option<FullscreenBehavior>,
) -> Result<Preferences, String> {
    if always_on_top.is_none() && fullscreen.is_none() {
        return Ok(preferences(&app));
    }
    let next = update(&app, |p| {
        if let Some(value) = always_on_top {
            p.always_on_top = value;
        }
        if let Some(value) = fullscreen {
            p.fullscreen = value;
        }
    })?;
    refresh(&app)?;
    Ok(next)
}

/// Explicit recovery also brings an offscreen/minimized window back to the primary display.
#[tauri::command]
pub async fn restore_float(app: tauri::AppHandle) -> Result<(), String> {
    open(&app, true)
}

pub fn open(app: &tauri::AppHandle, reset_position: bool) -> Result<(), String> {
    let existing = app.get_webview_window(super::LABEL);
    let created = existing.is_none();
    let window = if let Some(window) = existing {
        window
    } else {
        tauri::WebviewWindowBuilder::new(
            app,
            super::LABEL,
            tauri::WebviewUrl::App("index.html#float".into()),
        )
        .title("ShibaFiler")
        .inner_size(super::SIZE, super::SIZE)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .focused(false)
        .always_on_top(preferences(app).always_on_top)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        // WebView2 needs a visible native window to register its file drop targets.
        .build()
        .map_err(|e| e.to_string())?
    };
    let result = (|| {
        if created {
            super::show_at(&window, reset_position).map_err(|e| e.to_string())?;
        } else if reset_position {
            super::recover_position(&window).map_err(|e| e.to_string())?;
        }
        set_enabled(app, true)?;
        refresh(app)
    })();
    if result.is_err() && created {
        // A failed initialization must not leave an invisible window that looks "on".
        let _ = window.destroy();
    }
    result
}

pub fn toggle(app: &tauri::AppHandle) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window(super::LABEL) {
        set_enabled(app, false)?;
        super::remember(app);
        if let Err(error) = window.close() {
            let _ = set_enabled(app, true);
            return Err(error.to_string());
        }
        Ok(false)
    } else {
        open(app, false)?;
        Ok(true)
    }
}

pub fn refresh(app: &tauri::AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window(super::LABEL) else {
        return Ok(());
    };
    let prefs = preferences(app);
    if !prefs.enabled {
        return Ok(());
    }
    let fullscreen = super::fullscreen::on_same_screen(&window);
    super::fullscreen::apply(&window, prefs.presentation(fullscreen))
}

pub fn start(app: tauri::AppHandle) {
    // Window creation runs off the event thread, as required by WebView2.
    std::thread::spawn(move || {
        if preferences(&app).enabled
            && let Err(error) = open(&app, false)
        {
            eprintln!("Could not restore floating window: {error}");
        }
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let handle = app.clone();
            if app
                .run_on_main_thread(move || {
                    let _ = refresh(&handle);
                })
                .is_err()
            {
                break;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_geometry_but_remembers_explicit_close_across_restarts() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!read_preferences(dir.path()).enabled);
        std::fs::write(dir.path().join("float-position.json"), r#"{"x":40,"y":40}"#).unwrap();
        assert!(read_preferences(dir.path()).enabled);
        for enabled in [false, true] {
            let prefs = Preferences {
                enabled,
                always_on_top: false,
                fullscreen: FullscreenBehavior::Unpin,
            };
            std::fs::write(
                dir.path().join("float-preferences.json"),
                serde_json::to_vec(&prefs).unwrap(),
            )
            .unwrap();
            assert_eq!(read_preferences(dir.path()), prefs);
        }
    }

    #[test]
    fn fullscreen_is_temporary_and_respects_manual_unpinning() {
        for behavior in [
            FullscreenBehavior::Hide,
            FullscreenBehavior::Unpin,
            FullscreenBehavior::Keep,
        ] {
            for on_top in [false, true] {
                let prefs = Preferences {
                    enabled: true,
                    always_on_top: on_top,
                    fullscreen: behavior,
                };
                assert_eq!(
                    prefs.presentation(false),
                    Presentation {
                        hidden: false,
                        on_top
                    }
                );
                assert_eq!(
                    prefs.presentation(true),
                    Presentation {
                        hidden: behavior == FullscreenBehavior::Hide,
                        on_top: on_top && behavior == FullscreenBehavior::Keep,
                    }
                );
                // Suppression does not change the persisted intent.
                let restored: Preferences =
                    serde_json::from_slice(&serde_json::to_vec(&prefs).unwrap()).unwrap();
                assert_eq!(
                    restored.presentation(false),
                    Presentation {
                        hidden: false,
                        on_top
                    }
                );
            }
        }
        assert!(Preferences::default().presentation(false).hidden);
    }
}
