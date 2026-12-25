//! The clipboard of X11, through GTK: read its text, put text on it that clipboard managers leave out, and give back
//! what was there before.

use super::{on_main, x11};
use gtk::{gdk::Atom, Clipboard, SelectionData, TargetEntry, TargetFlags};
use std::{
    error::Error,
    sync::{
        mpsc::{channel, Receiver, Sender},
        Mutex,
    },
    thread,
    time::Duration,
};
use tauri::AppHandle;
use x11rb::{
    connection::Connection,
    protocol::{
        xfixes::{ConnectionExt as _, SelectionEventMask},
        xproto::ConnectionExt as _,
        Event,
    },
};

pub type Owner = AppHandle;

/// X11 has as many clipboards as there are names. The tests have their own, so they never touch the one in use.
const NAME: &str = if cfg!(test) { "HAHOE_TEST" } else { "CLIPBOARD" };
/// More than this is not worth holding twice: the kinds past it are left out
const MOST_KEPT: usize = 64 << 20;
/// The kinds a text is asked for
const TEXT: [&str; 5] = ["UTF8_STRING", "text/plain;charset=utf-8", "text/plain", "STRING", "TEXT"];
/// What clipboard managers know as a password, neither listed nor kept, when it says "secret"
const PRIVATE: &str = "x-kde-passwordManagerHint";
/// Not contents: the list of the kinds, when it was copied, and orders to the program that has it
const NOT_KEPT: [&str; 5] = ["TARGETS", "TIMESTAMP", "MULTIPLE", "SAVE_TARGETS", "DELETE"];

/// What was on the clipboard: the bytes and their type for each kind it could be asked for
#[derive(Clone, Default)]
pub struct Snapshot(Vec<(String, String, Vec<u8>)>);

fn clipboard() -> Clipboard {
    Clipboard::get(&Atom::intern(NAME))
}

/// From here on the X server tells of every change
pub fn watch() -> Result<(), Box<dyn Error>> {
    let (server, root) = x11().ok_or("there is no X server")?;
    server.xfixes_query_version(5, 0)?.reply()?;
    let name = server.intern_atom(false, NAME.as_bytes())?.reply()?.atom;
    let changes = SelectionEventMask::SET_SELECTION_OWNER | SelectionEventMask::SELECTION_WINDOW_DESTROY | SelectionEventMask::SELECTION_CLIENT_CLOSE;
    server.xfixes_select_selection_input(*root, name, changes)?.check()?;
    Ok(())
}

/// Changes with every change of the clipboard, by any program
pub fn sequence() -> u32 {
    static CHANGES: Mutex<u32> = Mutex::new(0);
    // One thread at a time: a change that another one has just taken must be counted before this one answers
    let mut changes = CHANGES.lock().unwrap();
    if let Some((server, _)) = x11() {
        // Once this is answered, everything that came before it is here
        let _ = server.get_input_focus().map(|asked| asked.reply());
        while let Ok(Some(event)) = server.poll_for_event() {
            if matches!(event, Event::XfixesSelectionNotify(_)) {
                *changes += 1;
            }
        }
    }
    *changes
}

/// The clipboard could not be reached
#[derive(Debug, PartialEq)]
pub struct Busy;

/// The text on the clipboard, empty when there is none
pub fn read_text(app: Owner) -> Result<String, Busy> {
    on_main(&app, text_now).ok_or(Busy)
}

fn text_now() -> String {
    clipboard().wait_for_text().map(|text| text.to_string()).unwrap_or_default()
}

/// Why nothing was put on the clipboard
#[derive(Debug, PartialEq)]
pub enum Refused {
    /// It would not take the text
    Busy,
    /// Something else was copied since
    Newer,
}

/// Puts text on the clipboard, with `since` only when nothing was copied after that sequence number.
/// Returns what was there and the new sequence number.
pub fn replace_text(app: Owner, text: &str, since: Option<u32>) -> Result<(Snapshot, u32), Refused> {
    let text = text.to_owned();
    on_main(&app, move || replace(text, None, since)).unwrap_or(Err(Refused::Busy))
}

/// Puts text on the clipboard; the receiver tells when a program asks for it, with 0 for the process, which X11 does
/// not name.
/// So it is known when a paste has been read, and the clipboard is not given back too early: the program would then
/// paste the original.
pub fn lend_text(app: Owner, text: &str) -> Option<(Snapshot, u32, Receiver<u32>)> {
    let (tell, read) = channel();
    let text = text.to_owned();
    let (before, ours) = on_main(&app, move || replace(text, Some(tell), None))?.ok()?;
    Some((before, ours, read))
}

/// GNOME reads a new clipboard for itself, which is not the paste. On Wayland it hands the text to the windows right
/// before that: with Ctrl+V pressed any earlier they would paste the original. False when it has not read it.
pub fn is_handed_over(read: &Receiver<u32>, wayland: bool) -> bool {
    if read.recv_timeout(Duration::from_secs(1)).is_err() && wayland {
        return false;
    }
    // Another program that watches the clipboard reads it at about the same time
    thread::sleep(Duration::from_millis(100));
    while read.try_recv().is_ok() {}
    true
}

fn replace(text: String, tell: Option<Sender<u32>>, since: Option<u32>) -> Result<(Snapshot, u32), Refused> {
    let before = snapshot();
    // Looked at last: reading what is there takes a moment, and nothing holds the clipboard still meanwhile
    if since.is_some_and(|since| since != sequence()) {
        return Err(Refused::Newer);
    }
    let kinds: Vec<_> = TEXT.iter().zip(0..).map(|(name, n)| TargetEntry::new(name, TargetFlags::empty(), n)).collect();
    let taken = put(kinds, move |answer, _| {
        answer.set_text(&text);
        if let Some(tell) = &tell {
            let _ = tell.send(0);
        }
    });
    if taken { Ok((before, sequence())) } else { Err(Refused::Busy) }
}

/// Offers these kinds and answers for them once a program asks. Everything is marked private, also what is given back:
/// it was listed when it was copied, and is not a new copy.
fn put(mut kinds: Vec<TargetEntry>, answer_with: impl Fn(&SelectionData, usize) + 'static) -> bool {
    kinds.push(TargetEntry::new(PRIVATE, TargetFlags::empty(), u32::MAX));
    clipboard().set_with_data(&kinds, move |_, answer, n| match n {
        u32::MAX => answer.set(&answer.target(), 8, b"secret"),
        n => answer_with(answer, n as usize),
    })
}

/// Gives the clipboard back, unless something else was copied since `ours`
pub fn give_back(app: Owner, before: &Snapshot, ours: u32) {
    let before = before.clone();
    on_main(&app, move || put_back(before, ours));
}

fn put_back(before: Snapshot, ours: u32) {
    if sequence() != ours {
        return;
    }
    if before.0.is_empty() {
        return clipboard().clear();
    }
    let kinds = before.0.iter().zip(0..).map(|((name, ..), n)| TargetEntry::new(name, TargetFlags::empty(), n)).collect();
    put(kinds, move |answer, n| answer.set(&Atom::intern(&before.0[n].1), 8, &before.0[n].2));
}

fn snapshot() -> Snapshot {
    let clipboard = clipboard();
    let mut total = 0;
    let mut kept = vec![];
    for kind in clipboard.wait_for_targets().unwrap_or_default() {
        let name = kind.name().to_string();
        if name == PRIVATE || NOT_KEPT.contains(&name.as_str()) {
            continue;
        }
        let Some(data) = clipboard.wait_for_contents(&kind).filter(|data| data.format() == 8) else { continue };
        let bytes = data.data();
        // Only this one is left out: the text may come after a big picture
        if total + bytes.len() > MOST_KEPT {
            continue;
        }
        total += bytes.len();
        kept.push((name, data.data_type().name().to_string(), bytes));
    }
    Snapshot(kept)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waits_until_gnome_has_the_text() {
        let (tell, read) = channel();
        assert!(!is_handed_over(&read, true), "the windows may still have the original");
        assert!(is_handed_over(&read, false), "X11 programs ask this one");
        tell.send(0).unwrap();
        tell.send(0).unwrap();
        assert!(is_handed_over(&read, true));
        assert!(read.try_recv().is_err(), "that was not the paste");
    }

    fn has(kind: &str) -> bool {
        clipboard().wait_for_targets().unwrap_or_default().iter().any(|k| k.name() == kind)
    }

    /// Needs an X server: `xvfb-run cargo test`
    #[test]
    fn lends_the_clipboard_and_gives_it_back() {
        const HTML: &str = "text/html";
        gtk::init().unwrap();
        watch().unwrap();
        assert_eq!(text_now(), "");

        // A copy with a format of its own beside the text, as a browser makes
        let kinds = [TargetEntry::new("UTF8_STRING", TargetFlags::empty(), 0), TargetEntry::new(HTML, TargetFlags::empty(), 1)];
        assert!(clipboard().set_with_data(&kinds, |_, answer, n| match n {
            0 => drop(answer.set_text("김하늘 😀")),
            _ => answer.set(&answer.target(), 8, "<b>김하늘</b>".as_bytes()),
        }));
        assert_eq!(text_now(), "김하늘 😀");

        let (before, ours) = replace("[이름1] 😀".into(), None, None).unwrap();
        assert_eq!(text_now(), "[이름1] 😀");
        assert!(has(PRIVATE));
        assert!(!has(HTML), "the original must not stay beside the masked text");

        put_back(before, ours);
        assert_eq!(text_now(), "김하늘 😀");
        assert!(has(HTML));

        // Something the user copied meanwhile stays
        let read = sequence();
        let (before, ours) = replace("[이름1]".into(), None, Some(read)).unwrap();
        replace("새로 복사한 글".into(), None, None).unwrap();
        assert_eq!(replace("되돌린 답변".into(), None, Some(read)).err(), Some(Refused::Newer));
        put_back(before, ours);
        assert_eq!(text_now(), "새로 복사한 글");

        // Lent text is known to have been read
        let (tell, heard) = channel();
        let (before, ours) = replace("[이름2]".into(), Some(tell), None).unwrap();
        assert!(heard.recv_timeout(Duration::from_millis(100)).is_err(), "nobody has read it yet");
        assert_eq!(text_now(), "[이름2]");
        assert!(heard.recv_timeout(Duration::from_secs(1)).is_ok());
        assert_eq!(text_now(), "[이름2]", "some programs read it twice");
        put_back(before, ours);
        assert_eq!(text_now(), "새로 복사한 글");
    }
}
