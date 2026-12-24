//! Starting when the user signs in: a file in the user's own LaunchAgents.

use std::{env, fs, io::ErrorKind, path::PathBuf};

const NAME: &str = "io.github.timu-code.hahoe";

/// Started at sign-in: wait in the menu bar, without the window
pub const HIDDEN: &str = "--hidden";

fn file() -> Result<PathBuf, String> {
    let home = env::var_os("HOME").ok_or("no home folder")?;
    Ok(PathBuf::from(home).join(format!("Library/LaunchAgents/{NAME}.plist")))
}

pub fn is_on() -> bool {
    file().is_ok_and(|file| file.exists())
}

pub fn set(on: bool) -> Result<(), String> {
    let file = file()?;
    if !on {
        return match fs::remove_file(file) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    let program = env::current_exe().map_err(|e| e.to_string())?;
    fs::create_dir_all(file.parent().expect("a file in a folder")).map_err(|e| e.to_string())?;
    fs::write(file, agent(&program.to_string_lossy())).map_err(|e| e.to_string())
}

fn agent(program: &str) -> String {
    let program = program.replace('&', "&amp;").replace('<', "&lt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{NAME}</string>
  <key>ProgramArguments</key><array><string>{program}</string><string>{HIDDEN}</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
"#
    )
}

#[cfg(test)]
mod tests {
    #[test]
    fn writes_a_path_that_xml_can_hold() {
        assert!(super::agent("/Users/a&b/Hahoe.app/Contents/MacOS/hahoe-desktop").contains("<string>/Users/a&amp;b/Hahoe.app/Contents/MacOS/hahoe-desktop</string>"));
    }
}
