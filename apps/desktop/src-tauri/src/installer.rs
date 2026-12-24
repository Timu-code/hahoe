//! The menu of the installer for macOS and Linux. A terminal is given a file with the command from the README, as each
//! of them takes a longer command in a way of its own.

use std::{fs, os::unix::fs::PermissionsExt, path::PathBuf};
use tauri::{AppHandle, Manager};

const SCRIPT: &str = r#"#!/bin/sh
rm -f "$0"
if menu=$(curl -fsSL https://raw.githubusercontent.com/Timu-code/hahoe/main/install.sh); then
  sh -c "$menu"
else
  echo '설치 메뉴를 열지 못했습니다. 인터넷 연결을 확인해 주세요.'
fi
printf 'Enter를 누르면 창을 닫습니다: '
read -r _
"#;

/// Writes the file into the program's own folder, where no other user can change it. It removes itself once it runs.
pub fn script(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    // The ending by which macOS knows what a terminal opens
    let file = folder.join("setup.command");
    fs::create_dir_all(folder)
        .and_then(|_| fs::write(&file, SCRIPT))
        .and_then(|_| fs::set_permissions(&file, fs::Permissions::from_mode(0o700)))
        .map_err(|e| e.to_string())?;
    Ok(file)
}
