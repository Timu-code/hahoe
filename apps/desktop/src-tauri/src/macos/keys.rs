//! The keyboard of macOS: wait for the shortcut to be let go, then press Command+V in the program the user is in.

use objc2_app_kit::NSWorkspace;
use objc2_foundation::{NSDictionary, NSNumber, NSString};
use std::{
    ffi::c_void,
    ptr::null,
    sync::Once,
    thread,
    time::{Duration, Instant},
};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceKeyState(state: i32, key: u16) -> bool;
    fn CGEventCreateKeyboardEvent(source: *const c_void, key: u16, down: bool) -> *const c_void;
    fn CGEventSetFlags(event: *const c_void, flags: u64);
    fn CGEventPost(tap: u32, event: *const c_void);
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
    fn AXIsProcessTrustedWithOptions(options: &NSDictionary<NSString, NSNumber>) -> bool;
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

    /// Waits until the program answers. False when it does not in a long while.
    pub fn answers(&self) -> bool {
        /// kAXErrorCannotComplete
        const NO_ANSWER: i32 = -25204;
        unsafe {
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

/// Needs the user's leave (Privacy & Security, Accessibility), which the system asks for, once while the program runs.
/// There is a narrower one, for the keys alone, but with it nobody says whether a program answers.
pub fn press_paste() -> Result<(), &'static str> {
    /// The key of V, whatever the layout writes with it
    const V: u16 = 9;
    const COMMAND: u64 = 1 << 20;
    const KEYBOARD: u32 = 0;
    static ASKED: Once = Once::new();
    unsafe {
        if !AXIsProcessTrusted() {
            ASKED.call_once(|| {
                let ask = NSDictionary::from_slices(&[&*NSString::from_str("AXTrustedCheckOptionPrompt")], &[&*NSNumber::new_bool(true)]);
                AXIsProcessTrustedWithOptions(&ask);
            });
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
