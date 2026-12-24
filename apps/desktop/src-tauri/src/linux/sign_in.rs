//! Starting when the user signs in: a file in the user's own autostart folder.

use std::{env, fs, io::ErrorKind, path::PathBuf};

/// Started at sign-in: wait in the tray, without the window
pub const HIDDEN: &str = "--hidden";

fn file() -> Result<PathBuf, String> {
    let settings = env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|path| path.is_absolute());
    let settings = settings.or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".config")));
    Ok(settings.ok_or("no home folder")?.join("autostart/io.github.timu-code.hahoe.desktop"))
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
    fs::write(file, entry(&program.to_string_lossy())).map_err(|e| e.to_string())
}

fn entry(program: &str) -> String {
    let mut quoted = String::new();
    for c in program.chars() {
        match c {
            // Escaped for the command, and the escape once more for the file
            '"' | '`' | '$' => quoted.extend(["\\\\", &c.to_string()]),
            '\\' => quoted.push_str("\\\\\\\\"),
            '%' => quoted.push_str("%%"),
            _ => quoted.push(c),
        }
    }
    format!("[Desktop Entry]\nType=Application\nName=Hahoe\nExec=\"{quoted}\" {HIDDEN}\n")
}

#[cfg(test)]
mod tests {
    #[test]
    fn writes_a_path_that_the_file_can_hold() {
        assert!(super::entry("/home/a b/$x/100%/hahoe-desktop").contains("Exec=\"/home/a b/\\\\$x/100%%/hahoe-desktop\" --hidden\n"));
    }
}
