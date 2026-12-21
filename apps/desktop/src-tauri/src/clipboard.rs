//! The clipboard: read its text, put text on it that Windows neither lists in its history nor syncs, and
//! give back what was there before.

use std::{thread, time::Duration};
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND},
        System::{
            DataExchange::{
                CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData, GetClipboardFormatNameW,
                GetClipboardSequenceNumber, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE},
        },
    },
};

const CF_UNICODETEXT: u32 = 13;
/// More than this is not worth holding twice: the formats past it are left out
const MOST_KEPT: usize = 64 << 20;

/// The clipboard, open until this is dropped
struct Open;

impl Open {
    /// Another program may hold the clipboard for a moment
    fn new(owner: HWND) -> Option<Self> {
        for _ in 0..20 {
            if unsafe { OpenClipboard(Some(owner)) }.is_ok() {
                return Some(Self);
            }
            thread::sleep(Duration::from_millis(15));
        }
        None
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

/// What was on the clipboard, by format
pub struct Snapshot(Vec<(u32, Vec<u8>)>);

/// Changes with every change of the clipboard, by any program
pub fn sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

pub fn read_text(owner: HWND) -> Option<String> {
    let _open = Open::new(owner)?;
    let bytes = get(CF_UNICODETEXT)?;
    let units: Vec<u16> = bytes.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).take_while(|&u| u != 0).collect();
    Some(String::from_utf16_lossy(&units))
}

/// Puts text on the clipboard. Returns what was there and the new sequence number, or None when nothing changed hands.
pub fn replace_text(owner: HWND, text: &str) -> Option<(Snapshot, u32)> {
    let open = Open::new(owner)?;
    let before = snapshot();
    unsafe { EmptyClipboard() }.ok()?;
    let units: Vec<u8> = text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect();
    if !put(CF_UNICODETEXT, &units) {
        fill(&before);
        return None;
    }
    keep_private();
    drop(open);
    Some((before, sequence()))
}

/// Gives the clipboard back, unless something else was copied since `ours`
pub fn give_back(owner: HWND, before: &Snapshot, ours: u32) {
    let Some(_open) = Open::new(owner) else { return };
    if sequence() != ours || unsafe { EmptyClipboard() }.is_err() {
        return;
    }
    fill(before);
    // It was listed when it was copied; it is not a new copy
    keep_private();
}

fn fill(before: &Snapshot) {
    for (format, bytes) in &before.0 {
        put(*format, bytes);
    }
}

/// Asks clipboard managers, the history (Win+V) and the sync between devices to leave this one out
fn keep_private() {
    for name in [
        w!("ExcludeClipboardContentFromMonitorProcessing"),
        w!("CanIncludeInClipboardHistory"),
        w!("CanUploadToCloudClipboard"),
    ] {
        put(unsafe { RegisterClipboardFormatW(PCWSTR(name.0)) }, &0u32.to_le_bytes());
    }
}

fn snapshot() -> Snapshot {
    let mut kept = Vec::new();
    let mut total = 0;
    let mut format = 0;
    loop {
        format = unsafe { EnumClipboardFormats(format) };
        if format == 0 {
            return Snapshot(kept);
        }
        if !is_memory(format) {
            continue;
        }
        if let Some(bytes) = get(format) {
            total += bytes.len();
            if total > MOST_KEPT {
                return Snapshot(kept);
            }
            kept.push((format, bytes));
        }
    }
}

/// Whether a format is a block of memory that can be copied. Windows makes the bitmap handles again from
/// the image data beside them, and the OLE ones only mean something to the program that put them there.
fn is_memory(format: u32) -> bool {
    match format {
        2 | 3 | 9 | 14 | 0x80..=0x8E | 0x200..=0x3FF => false,
        0xC000.. => {
            let mut name = [0u16; 64];
            let n = unsafe { GetClipboardFormatNameW(format, &mut name) } as usize;
            !matches!(String::from_utf16_lossy(&name[..n]).as_str(), "DataObject" | "Ole Private Data")
        }
        _ => true,
    }
}

fn get(format: u32) -> Option<Vec<u8>> {
    unsafe {
        let block = HGLOBAL(GetClipboardData(format).ok()?.0);
        let size = GlobalSize(block);
        let at = GlobalLock(block);
        if at.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(at as *const u8, size).to_vec();
        let _ = GlobalUnlock(block);
        Some(bytes)
    }
}

fn put(format: u32, bytes: &[u8]) -> bool {
    unsafe {
        let Ok(block) = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1)) else { return false };
        let at = GlobalLock(block);
        if at.is_null() {
            let _ = GlobalFree(Some(block));
            return false;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), at as *mut u8, bytes.len());
        let _ = GlobalUnlock(block);
        // From here on the block belongs to Windows
        let done = SetClipboardData(format, Some(HANDLE(block.0))).is_ok();
        if !done {
            let _ = GlobalFree(Some(block));
        }
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::System::StationsAndDesktops::{CreateWindowStationW, SetProcessWindowStation};

    /// A window station has a clipboard of its own, so the test never touches the one in use. Windows may hand
    /// out the station of an earlier run, with what that run left on it.
    fn own_clipboard() {
        unsafe {
            const ALL_ACCESS: u32 = 0x37F;
            let station = CreateWindowStationW(PCWSTR::null(), 0, ALL_ACCESS, None).unwrap();
            SetProcessWindowStation(station).unwrap();
            let _open = Open::new(HWND::default()).unwrap();
            EmptyClipboard().unwrap();
        }
    }

    fn has(name: PCWSTR) -> bool {
        let _open = Open::new(HWND::default()).unwrap();
        get(unsafe { RegisterClipboardFormatW(name) }).is_some()
    }

    #[test]
    fn lends_the_clipboard_and_gives_it_back() {
        own_clipboard();
        let me = HWND::default();
        assert_eq!(read_text(me), None);

        // A copy with a format of its own beside the text, as a browser makes
        let html = unsafe { RegisterClipboardFormatW(w!("HTML Format")) };
        {
            let _open = Open::new(me).unwrap();
            unsafe { EmptyClipboard() }.unwrap();
            let text: Vec<u8> = "김하늘 😀\0".encode_utf16().flat_map(u16::to_le_bytes).collect();
            assert!(put(CF_UNICODETEXT, &text));
            assert!(put(html, "<b>김하늘</b>".as_bytes()));
        }
        assert_eq!(read_text(me).as_deref(), Some("김하늘 😀"));

        let (before, ours) = replace_text(me, "[이름1] 😀").unwrap();
        assert_eq!(read_text(me).as_deref(), Some("[이름1] 😀"));
        assert!(has(w!("ExcludeClipboardContentFromMonitorProcessing")));
        assert!(has(w!("CanIncludeInClipboardHistory")));
        assert!(!has(w!("HTML Format")), "the original must not stay beside the masked text");

        give_back(me, &before, ours);
        assert_eq!(read_text(me).as_deref(), Some("김하늘 😀"));
        {
            let _open = Open::new(me).unwrap();
            assert!(get(html).unwrap().starts_with("<b>김하늘</b>".as_bytes()));
        }

        // Something the user copied meanwhile stays
        let (before, ours) = replace_text(me, "[이름1]").unwrap();
        replace_text(me, "새로 복사한 글").unwrap();
        give_back(me, &before, ours);
        assert_eq!(read_text(me).as_deref(), Some("새로 복사한 글"));
    }
}
