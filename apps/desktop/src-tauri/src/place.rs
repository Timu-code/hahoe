//! Where the window was and how large, so it opens there the next time: for the systems where Tauri's own calls do.

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

/// left, top, width, height, and whether it fills the screen
type Place = (i32, i32, u32, u32, bool);

fn file(window: &WebviewWindow) -> Option<PathBuf> {
    // A build under development leaves the place of the installed one alone
    let name = if cfg!(debug_assertions) { "window-debug.json" } else { "window.json" };
    Some(window.app_handle().path().app_local_data_dir().ok()?.join(name))
}

fn kept(window: &WebviewWindow) -> Option<Place> {
    serde_json::from_str(&fs::read_to_string(file(window)?).ok()?).ok()
}

/// The window has been put where it was. One that only waits in the tray has no place of its own yet.
static PLACED: AtomicBool = AtomicBool::new(false);

pub fn keep(window: &WebviewWindow) {
    let place = || -> Option<Place> {
        if window.is_maximized().ok()? {
            // Where it goes back to is the last place it had before
            let (left, top, width, height, _) = kept(window)?;
            return Some((left, top, width, height, true));
        }
        let (at, size) = (window.outer_position().ok()?, window.inner_size().ok()?);
        Some((at.x, at.y, size.width, size.height, false))
    };
    if !PLACED.load(Ordering::SeqCst) {
        return;
    }
    if let (Some(file), Some(place)) = (file(window), place()) {
        // Without it the window opens where the system puts it
        let _ = file.parent().map(fs::create_dir_all);
        let _ = fs::write(file, serde_json::to_string(&place).expect("only numbers"));
    }
}

/// The first time ever: in the middle of the screen, and no higher than the bars of the system leave room for
fn centre(window: &WebviewWindow) {
    let screen = window.current_monitor().ok().flatten().or(window.primary_monitor().ok().flatten());
    let (Some(screen), Ok(size)) = (screen, window.inner_size()) else { return };
    let (at, room) = (screen.work_area().position, screen.work_area().size);
    let height = size.height.min(room.height);
    let _ = window.set_size(PhysicalSize::new(size.width, height));
    let _ = window.set_position(PhysicalPosition::new(at.x + (room.width as i32 - size.width as i32) / 2, at.y + (room.height - height) as i32 / 2));
}

/// Puts the window where it was, the first time it shows
pub fn restore(window: &WebviewWindow) {
    if PLACED.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some((left, top, width, height, full)) = kept(window) else {
        centre(window);
        // Kept from the start: a window that is made to fill the screen at once has a place to go back to
        return keep(window);
    };
    let (x, y) = (left + width as i32 / 2, top + height as i32 / 2);
    let holds = |screen: &Monitor| {
        let (at, size) = (screen.position(), screen.size());
        (at.x..at.x + size.width as i32).contains(&x) && (at.y..at.y + size.height as i32).contains(&y)
    };
    // A screen that is gone would take the window with it
    if window.available_monitors().is_ok_and(|screens| screens.iter().any(holds)) {
        let _ = window.set_size(PhysicalSize::new(width, height));
        let _ = window.set_position(PhysicalPosition::new(left, top));
    }
    if full {
        let _ = window.maximize();
    }
}
