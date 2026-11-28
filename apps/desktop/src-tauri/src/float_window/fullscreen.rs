//! Windows fullscreen detection uses client bounds, not maximized window bounds.
use super::behavior::Presentation;

#[cfg(windows)]
mod native {
    use windows::Win32::{
        Foundation::{HWND, POINT, RECT},
        Graphics::{
            Dwm::{
                DWM_CLOAKED_APP, DWMWA_CLOAK, DWMWA_CLOAKED, DwmGetWindowAttribute,
                DwmSetWindowAttribute,
            },
            Gdi::{
                ClientToScreen, GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO,
                MonitorFromWindow,
            },
        },
        UI::WindowsAndMessaging::{
            GWL_EXSTYLE, GetClassNameW, GetClientRect, GetForegroundWindow, GetShellWindow,
            GetWindowLongW, GetWindowThreadProcessId, HWND_NOTOPMOST, HWND_TOPMOST, IsIconic,
            IsWindowVisible, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos, WS_EX_TOPMOST,
        },
    };
    use windows::core::BOOL;

    pub(super) fn covers_screen(client: RECT, screen: RECT) -> bool {
        // Physical pixels throughout; tolerate rounding on mixed-DPI displays.
        const TOLERANCE: i64 = 2;
        client.right > client.left
            && client.bottom > client.top
            && i64::from(client.left) <= i64::from(screen.left) + TOLERANCE
            && i64::from(client.top) <= i64::from(screen.top) + TOLERANCE
            && i64::from(client.right) >= i64::from(screen.right) - TOLERANCE
            && i64::from(client.bottom) >= i64::from(screen.bottom) - TOLERANCE
    }

    pub fn on_same_screen(window: &tauri::WebviewWindow) -> bool {
        let Ok(float) = window.hwnd() else {
            return false;
        };
        // All handles are borrowed; none is retained beyond this observation.
        unsafe {
            let foreground = GetForegroundWindow();
            if foreground.0.is_null()
                || foreground == float
                || foreground == GetShellWindow()
                || !IsWindowVisible(foreground).as_bool()
                || IsIconic(foreground).as_bool()
            {
                return false;
            }
            let mut process = 0;
            GetWindowThreadProcessId(foreground, Some(&mut process));
            if process == std::process::id() {
                return false;
            }
            let mut class = [0_u16; 64];
            let length = GetClassNameW(foreground, &mut class) as usize;
            if matches!(
                String::from_utf16_lossy(&class[..length]).as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return false;
            }
            let monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONEAREST);
            if monitor.0.is_null() || monitor != MonitorFromWindow(float, MONITOR_DEFAULTTONEAREST)
            {
                return false;
            }
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            let mut client = RECT::default();
            let mut origin = POINT::default();
            if !GetMonitorInfoW(monitor, &mut info).as_bool()
                || GetClientRect(foreground, &mut client).is_err()
                || !ClientToScreen(foreground, &mut origin).as_bool()
            {
                return false;
            }
            client.left += origin.x;
            client.right += origin.x;
            client.top += origin.y;
            client.bottom += origin.y;
            covers_screen(client, info.rcMonitor)
        }
    }

    pub fn apply(
        window: &tauri::WebviewWindow,
        presentation: super::Presentation,
    ) -> Result<(), String> {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        apply_to(hwnd, presentation)
    }

    fn apply_to(hwnd: HWND, presentation: super::Presentation) -> Result<(), String> {
        unsafe {
            // Cloaking keeps the WebView, drop targets, panel state and native visibility
            // intact. Uncloaking does not activate the window or interrupt the player.
            // Only our own cloak bit is changed; virtual-desktop shell cloaking is respected.
            let mut cloaked = 0_u32;
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                (&mut cloaked as *mut u32).cast(),
                std::mem::size_of::<u32>() as u32,
            )
            .map_err(|e| e.to_string())?;
            if (cloaked & DWM_CLOAKED_APP != 0) != presentation.hidden {
                let hidden = BOOL::from(presentation.hidden);
                DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_CLOAK,
                    (&hidden as *const BOOL).cast(),
                    std::mem::size_of::<BOOL>() as u32,
                )
                .map_err(|e| e.to_string())?;
            }
            let on_top = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0;
            if on_top != presentation.on_top {
                // Tauri's Windows style updates can activate the window. Change only
                // z-order here, preserving the foreground player and the user's focus.
                SetWindowPos(
                    hwnd,
                    Some(if presentation.on_top {
                        HWND_TOPMOST
                    } else {
                        HWND_NOTOPMOST
                    }),
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                )
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        #[ignore = "requires an interactive Windows desktop with DWM"]
        fn native_visibility_and_pin_roundtrip_preserves_foreground() {
            use windows::{
                Win32::UI::WindowsAndMessaging::{
                    CreateWindowExW, DestroyWindow, SW_SHOWNOACTIVATE, ShowWindow,
                    WS_EX_TOOLWINDOW, WS_POPUP,
                },
                core::w,
            };
            struct TestWindow(HWND);
            impl Drop for TestWindow {
                fn drop(&mut self) {
                    unsafe {
                        let _ = DestroyWindow(self.0);
                    }
                }
            }
            unsafe {
                let window = TestWindow(
                    CreateWindowExW(
                        WS_EX_TOOLWINDOW,
                        w!("STATIC"),
                        w!("ShibaFiler visibility test"),
                        WS_POPUP,
                        -32000,
                        -32000,
                        10,
                        10,
                        None,
                        None,
                        None,
                        None,
                    )
                    .unwrap(),
                );
                let _ = ShowWindow(window.0, SW_SHOWNOACTIVATE);
                let foreground = GetForegroundWindow();
                for (hidden, on_top) in [
                    (false, true),
                    (true, false),
                    (false, true),
                    (false, false),
                    (false, true),
                ] {
                    apply_to(window.0, super::super::Presentation { hidden, on_top }).unwrap();
                    let mut cloaked = 0_u32;
                    DwmGetWindowAttribute(
                        window.0,
                        DWMWA_CLOAKED,
                        (&mut cloaked as *mut u32).cast(),
                        std::mem::size_of::<u32>() as u32,
                    )
                    .unwrap();
                    assert_eq!(cloaked & DWM_CLOAKED_APP != 0, hidden);
                    assert_eq!(
                        GetWindowLongW(window.0, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0,
                        on_top
                    );
                    assert!(
                        IsWindowVisible(window.0).as_bool(),
                        "native visibility and drop targets stay intact"
                    );
                    assert_eq!(
                        GetForegroundWindow(),
                        foreground,
                        "fullscreen transitions must not take focus"
                    );
                }
            }
        }

        #[test]
        fn recognizes_fullscreen_but_not_maximized_or_windowed_players() {
            let screen = RECT {
                left: 0,
                top: 0,
                right: 2560,
                bottom: 1440,
            };
            assert!(covers_screen(screen, screen));
            assert!(!covers_screen(
                RECT {
                    top: 34,
                    bottom: 1392,
                    ..screen
                },
                screen
            ));
            // A maximized window still has a title bar even with auto-hidden taskbar.
            assert!(!covers_screen(RECT { top: 34, ..screen }, screen));
            assert!(!covers_screen(RECT::default(), screen));
            let left = RECT {
                left: -3840,
                top: -120,
                right: 0,
                bottom: 2040,
            };
            assert!(covers_screen(left, left));
            assert!(covers_screen(
                RECT {
                    left: -3839,
                    top: -119,
                    right: -1,
                    bottom: 2039
                },
                left
            ));
            assert!(!covers_screen(screen, left));
        }
    }
}

#[cfg(windows)]
pub use native::{apply, on_same_screen};

#[cfg(not(windows))]
pub fn on_same_screen(_window: &tauri::WebviewWindow) -> bool {
    false
}

#[cfg(not(windows))]
pub fn apply(window: &tauri::WebviewWindow, presentation: Presentation) -> Result<(), String> {
    if window.is_always_on_top().map_err(|e| e.to_string())? != presentation.on_top {
        window
            .set_always_on_top(presentation.on_top)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
