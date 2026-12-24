//! What only Windows has: its clipboard, its keys, its boxes and its terminal.

pub mod clipboard;
pub mod keys;
pub mod place;
pub mod sign_in;

use std::{os::windows::process::CommandExt, process::Command};
use tauri::{AppHandle, Manager, WebviewWindow};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::{
        Foundation::HWND,
        UI::{
            Shell::ShellExecuteW,
            WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONWARNING, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO, SW_SHOWNORMAL},
        },
    },
};

/// The window that owns what this program puts on the clipboard
pub fn owner(app: &AppHandle) -> HWND {
    app.get_webview_window("main").and_then(|window| window.hwnd().ok()).unwrap_or_default()
}

/// Once, when the window is there
pub fn set_up(window: &WebviewWindow) -> tauri::Result<()> {
    clipboard::hand_over(window.hwnd()?);
    Ok(())
}

/// Asks in a box of Windows, as the page does not answer
pub fn ask_restart(_: &AppHandle) -> bool {
    let answer = unsafe {
        MessageBoxW(
            None,
            w!("Hahoe가 응답하지 않아 아무것도 붙여넣거나 복사하지 않았습니다.\n지금 Ctrl+V를 누르면 원문이 그대로 붙습니다.\n\nHahoe를 다시 켤까요? 대응표는 지워집니다."),
            w!("Hahoe"),
            MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | MB_TOPMOST,
        )
    };
    answer == IDYES
}

/// Opens a web address in the user's browser
pub fn open(url: &str) {
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
}

/// Runs the command from the README in a terminal of its own
pub fn open_installer(_: &AppHandle) -> Result<(), String> {
    const CREATE_NEW_CONSOLE: u32 = 0x10;
    const MENU: &str = "try { irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex } \
        catch { Write-Host '설치 메뉴를 열지 못했습니다. 인터넷 연결을 확인해 주세요.'; Write-Host $_.Exception.Message } \
        $null = Read-Host 'Enter를 누르면 창을 닫습니다'";
    let windows = std::env::var("SystemRoot").map_err(|e| e.to_string())?;
    Command::new(format!(r"{windows}\System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoProfile", "-Command", MENU])
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map(drop)
        .map_err(|e| e.to_string())
}
