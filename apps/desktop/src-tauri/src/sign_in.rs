//! Starting with Windows: a value in the user's own Run key, the one the installer writes too
//! (apps/web/public/install/menu.ps1).

use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ},
};

const RUN: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
/// Where Windows notes what the user turned off in the Task Manager or the settings
const APPROVED: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run");
const NAME: PCWSTR = w!("Hahoe");

/// Started by Windows: wait in the tray, without the window
pub const HIDDEN: &str = "--hidden";

pub fn is_on() -> bool {
    let mut state = [0u8; 12];
    let mut size = state.len() as u32;
    unsafe {
        let there = RegGetValueW(HKEY_CURRENT_USER, RUN, NAME, RRF_RT_REG_SZ, None, None, None).is_ok();
        let noted = RegGetValueW(HKEY_CURRENT_USER, APPROVED, NAME, RRF_RT_REG_BINARY, None, Some(state.as_mut_ptr().cast()), Some(&mut size)).is_ok();
        // An odd first byte is off
        there && !(noted && state[0] & 1 == 1)
    }
}

pub fn set(on: bool) -> Result<(), String> {
    if !on {
        return if is_on() { unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, NAME) }.ok().map_err(|e| e.to_string()) } else { Ok(()) };
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let command = HSTRING::from(format!("\"{}\" {HIDDEN}", exe.display()));
    let bytes = (command.len() + 1) * 2;
    unsafe {
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, APPROVED, NAME);
        RegSetKeyValueW(HKEY_CURRENT_USER, RUN, NAME, REG_SZ.0, Some(command.as_ptr().cast()), bytes as u32).ok().map_err(|e| e.to_string())
    }
}
