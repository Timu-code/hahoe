//! The keyboard of macOS: wait for the shortcut to be let go, then press Command+V in the program the user is in.

use objc2_app_kit::NSWorkspace;
use objc2_foundation::NSString;
use std::{
    ffi::c_void,
    ptr::null,
    thread,
    time::{Duration, Instant},
};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceKeyState(state: i32, key: u16) -> bool;
    fn CGEventCreateKeyboardEvent(source: *const c_void, key: u16, down: bool) -> *const c_void;
    fn CGEventSetFlags(event: *const c_void, flags: u64);
    fn CGEventPost(tap: u32, event: *const c_void);
    fn CGPreflightPostEventAccess() -> bool;
    fn CGRequestPostEventAccess() -> bool;
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
    fn AXUIElementCreateApplication(process: i32) -> *const c_void;
    fn AXUIElementSetMessagingTimeout(program: *const c_void, seconds: f32) -> i32;
    fn AXUIElementCopyAttributeValue(program: *const c_void, name: &NSString, value: *mut *const c_void) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(object: *const c_void);
}

/// The window in front is only known to programs the user lets read the screen
pub fn front_middle() -> Option<(f64, f64)> {
    None
}

/// Where the user is: the process of the program in front, 0 when there is none
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Place {
    program: i32,
}

impl Place {
    pub fn now() -> Place {
        Place { program: NSWorkspace::sharedWorkspace().frontmostApplication().map_or(0, |app| app.processIdentifier()) }
    }

    /// The keys still go to the program where the user pressed the shortcut
    pub fn is_here(&self) -> bool {
        self.program != 0 && Place::now() == *self
    }

    pub fn process(&self) -> u32 {
        self.program as u32
    }

    /// Waits until the program answers. False when it does not in a long while. Without the leave to ask, it counts as
    /// one that answers.
    pub fn answers(&self) -> bool {
        /// kAXErrorCannotComplete
        const NO_ANSWER: i32 = -25204;
        unsafe {
            if !AXIsProcessTrusted() {
                return true;
            }
            let program = AXUIElementCreateApplication(self.program);
            AXUIElementSetMessagingTimeout(program, 10.0);
            // Any question will do
            let mut role = null();
            let said = AXUIElementCopyAttributeValue(program, &NSString::from_str("AXRole"), &mut role);
            if !role.is_null() {
                CFRelease(role);
            }
            CFRelease(program);
            said != NO_ANSWER
        }
    }

    /// The shortcut leaves the focus where it was
    pub fn return_to(&self) {}
}

/// Waits until no key is down: Command+V with Option still held is another shortcut
pub fn wait_until_released() -> bool {
    /// What the keyboard and the programs hold down in this session
    const SESSION: i32 = 0;
    const CAPS_LOCK: u16 = 57;
    const FN: u16 = 63;
    let end = Instant::now() + Duration::from_secs(3);
    while (0..128).any(|key| key != CAPS_LOCK && key != FN && unsafe { CGEventSourceKeyState(SESSION, key) }) {
        if Instant::now() > end {
            return false;
        }
        thread::sleep(Duration::from_millis(10));
    }
    true
}

/// Only Windows moves to a menu when Alt is let go
pub fn keep_menu_shut() {}

/// Needs the user's leave (Privacy & Security, Accessibility), which the system then asks for once
pub fn press_paste() -> Result<(), &'static str> {
    /// The key of V, whatever the layout writes with it
    const V: u16 = 9;
    const COMMAND: u64 = 1 << 20;
    const KEYBOARD: u32 = 0;
    unsafe {
        // The second one also notices a leave that was given while the program runs
        if !CGPreflightPostEventAccess() && !AXIsProcessTrusted() {
            CGRequestPostEventAccess();
            return Err("not allowed");
        }
        for down in [true, false] {
            let event = CGEventCreateKeyboardEvent(null(), V, down);
            if event.is_null() {
                return Err("unread");
            }
            CGEventSetFlags(event, COMMAND);
            CGEventPost(KEYBOARD, event);
            CFRelease(event);
        }
    }
    Ok(())
}
