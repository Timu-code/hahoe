//! The clipboard of macOS: read its text, put text on it that clipboard managers leave out and that stays on this
//! Mac, and give back what was there before.

use objc2::{define_class, msg_send, rc::Retained, runtime::ProtocolObject, AnyThread, DefinedClass};
use objc2_app_kit::{
    NSPasteboard, NSPasteboardContentsOptions, NSPasteboardItem, NSPasteboardItemDataProvider, NSPasteboardType, NSPasteboardTypeString, NSPasteboardWriting,
};
use objc2_foundation::{NSArray, NSData, NSObject, NSObjectProtocol, NSString};
use std::{
    cell::RefCell,
    sync::mpsc::{channel, Receiver, Sender},
};
use tauri::AppHandle;

pub type Owner = AppHandle;

/// More than this is not worth holding twice: the kinds past it are left out
const MOST_KEPT: usize = 64 << 20;
/// Marks that clipboard managers know (nspasteboard.org): neither listed nor kept
const PRIVATE: [&str; 2] = ["org.nspasteboard.ConcealedType", "org.nspasteboard.TransientType"];

/// What was on the clipboard: the bytes of each thing that was copied, by type
#[derive(Clone, Default)]
pub struct Snapshot(Vec<Vec<(String, Vec<u8>)>>);

/// Changes with every change of the clipboard, by any program
pub fn sequence() -> u32 {
    count(&NSPasteboard::generalPasteboard())
}

fn count(board: &NSPasteboard) -> u32 {
    board.changeCount() as u32
}

/// Runs on the main thread, where AppKit wants its clipboard, and waits for the answer
fn general<T: Send + 'static>(app: &AppHandle, work: impl FnOnce(&NSPasteboard) -> T + Send + 'static) -> Option<T> {
    let (tell, done) = channel();
    app.run_on_main_thread(move || drop(tell.send(work(&NSPasteboard::generalPasteboard())))).ok()?;
    done.recv().ok()
}

/// The clipboard could not be reached
#[derive(Debug, PartialEq)]
pub struct Busy;

/// The text on the clipboard, empty when there is none
pub fn read_text(app: Owner) -> Result<String, Busy> {
    general(&app, text_of).ok_or(Busy)
}

fn text_of(board: &NSPasteboard) -> String {
    board.stringForType(unsafe { NSPasteboardTypeString }).map(|text| text.to_string()).unwrap_or_default()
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
    general(&app, move |board| put_text(board, &text, since)).unwrap_or(Err(Refused::Busy))
}

fn put_text(board: &NSPasteboard, text: &str, since: Option<u32>) -> Result<(Snapshot, u32), Refused> {
    let item = NSPasteboardItem::new();
    item.setString_forType(&NSString::from_str(text), unsafe { NSPasteboardTypeString });
    replace(board, since, item)
}

/// Puts text on the clipboard that is only handed over once a program asks for it. The receiver tells when, with
/// 0 for the process, which macOS does not name.
/// So it is known when a paste has been read, and the clipboard is not given back too early: the program would then
/// paste the original.
pub fn lend_text(app: Owner, text: &str) -> Option<(Snapshot, u32, Receiver<u32>)> {
    let (tell, read) = channel();
    let text = text.to_owned();
    let (before, ours) = general(&app, move |board| lend(board, text, tell))?.ok()?;
    Some((before, ours, read))
}

fn lend(board: &NSPasteboard, text: String, tell: Sender<u32>) -> Result<(Snapshot, u32), Refused> {
    let lender = Lender::new(text, tell);
    let item = NSPasteboardItem::new();
    let kinds = NSArray::from_slice(&[unsafe { NSPasteboardTypeString }]);
    if !item.setDataProvider_forTypes(ProtocolObject::from_ref(&*lender), &kinds) {
        return Err(Refused::Busy);
    }
    let done = replace(board, None, item)?;
    LENDER.with_borrow_mut(|held| *held = Some(lender));
    Ok(done)
}

thread_local! {
    /// Held until the next one: nothing says that the clipboard itself keeps it
    static LENDER: RefCell<Option<Retained<Lender>>> = const { RefCell::new(None) };
}

struct Lent {
    text: String,
    tell: Sender<u32>,
}

define_class!(
    // SAFETY: NSObject asks nothing of its subclasses, and Lender does not implement Drop
    #[unsafe(super(NSObject))]
    #[ivars = Lent]
    struct Lender;

    unsafe impl NSObjectProtocol for Lender {}

    unsafe impl NSPasteboardItemDataProvider for Lender {
        /// A program reads the text
        #[unsafe(method(pasteboard:item:provideDataForType:))]
        fn hand_over(&self, _board: Option<&NSPasteboard>, item: &NSPasteboardItem, kind: &NSPasteboardType) {
            item.setString_forType(&NSString::from_str(&self.ivars().text), kind);
            let _ = self.ivars().tell.send(0);
        }
    }
);

impl Lender {
    fn new(text: String, tell: Sender<u32>) -> Retained<Self> {
        let lender = Self::alloc().set_ivars(Lent { text, tell });
        unsafe { msg_send![super(lender), init] }
    }
}

fn replace(board: &NSPasteboard, since: Option<u32>, item: Retained<NSPasteboardItem>) -> Result<(Snapshot, u32), Refused> {
    let before = snapshot(board);
    // Looked at last: reading what is there may take a moment, and nothing holds the clipboard still meanwhile
    if since.is_some_and(|since| since != count(board)) {
        return Err(Refused::Newer);
    }
    if !write(board, vec![item]) {
        write(board, items(&before));
        return Err(Refused::Busy);
    }
    Ok((before, count(board)))
}

/// Gives the clipboard back, unless something else was copied since `ours`
pub fn give_back(app: Owner, before: &Snapshot, ours: u32) {
    let before = before.clone();
    general(&app, move |board| put_back(board, &before, ours));
}

fn put_back(board: &NSPasteboard, before: &Snapshot, ours: u32) {
    if count(board) == ours {
        write(board, items(before));
    }
}

/// Everything written here is marked private, also what is given back: it was listed when it was copied, and is
/// not a new copy
fn write(board: &NSPasteboard, items: Vec<Retained<NSPasteboardItem>>) -> bool {
    // Not offered to the user's other devices either
    board.prepareForNewContentsWithOptions(NSPasteboardContentsOptions::CurrentHostOnly);
    if let Some(first) = items.first() {
        for mark in PRIVATE {
            first.setData_forType(&NSData::new(), &NSString::from_str(mark));
        }
    }
    let items: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>> = items.into_iter().map(ProtocolObject::from_retained).collect();
    items.is_empty() || board.writeObjects(&NSArray::from_retained_slice(&items))
}

fn snapshot(board: &NSPasteboard) -> Snapshot {
    let mut total = 0;
    let mut kept = Vec::new();
    for item in board.pasteboardItems().iter().flat_map(|items| items.to_vec()) {
        let mut kinds = Vec::new();
        for kind in item.types().to_vec() {
            let Some(data) = item.dataForType(&kind) else { continue };
            // Only this one is left out: the text may come after a big picture
            if total + data.len() > MOST_KEPT {
                continue;
            }
            total += data.len();
            kinds.push((kind.to_string(), data.to_vec()));
        }
        kept.push(kinds);
    }
    Snapshot(kept)
}

fn items(before: &Snapshot) -> Vec<Retained<NSPasteboardItem>> {
    let item = |kinds: &Vec<(String, Vec<u8>)>| {
        let item = NSPasteboardItem::new();
        for (kind, bytes) in kinds {
            item.setData_forType(&NSData::with_bytes(bytes), &NSString::from_str(kind));
        }
        item
    };
    before.0.iter().filter(|kinds| !kinds.is_empty()).map(item).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn has(board: &NSPasteboard, kind: &str) -> bool {
        board.types().is_some_and(|kinds| kinds.to_vec().iter().any(|k| k.to_string() == kind))
    }

    /// On a clipboard of its own, so the test never touches the one in use
    #[test]
    fn lends_the_clipboard_and_gives_it_back() {
        const HTML: &str = "public.html";
        let board = NSPasteboard::pasteboardWithUniqueName();
        assert_eq!(text_of(&board), "");

        // A copy with a format of its own beside the text, as a browser makes
        let copied = NSPasteboardItem::new();
        copied.setString_forType(&NSString::from_str("김하늘 😀"), unsafe { NSPasteboardTypeString });
        copied.setString_forType(&NSString::from_str("<b>김하늘</b>"), &NSString::from_str(HTML));
        board.clearContents();
        assert!(board.writeObjects(&NSArray::from_retained_slice(&[ProtocolObject::from_retained(copied)])));
        assert_eq!(text_of(&board), "김하늘 😀");

        let (before, ours) = put_text(&board, "[이름1] 😀", None).unwrap();
        assert_eq!(text_of(&board), "[이름1] 😀");
        assert!(PRIVATE.iter().all(|mark| has(&board, mark)));
        assert!(!has(&board, HTML), "the original must not stay beside the masked text");

        put_back(&board, &before, ours);
        assert_eq!(text_of(&board), "김하늘 😀");
        assert!(has(&board, HTML));

        // Something the user copied meanwhile stays
        let read = count(&board);
        let (before, ours) = put_text(&board, "[이름1]", Some(read)).unwrap();
        put_text(&board, "새로 복사한 글", None).unwrap();
        assert_eq!(put_text(&board, "되돌린 답변", Some(read)).err(), Some(Refused::Newer));
        put_back(&board, &before, ours);
        assert_eq!(text_of(&board), "새로 복사한 글");

        // Lent text is handed over when it is read, and that is known
        let (tell, heard) = channel();
        let (before, ours) = lend(&board, "[이름2]".into(), tell).unwrap();
        assert!(heard.recv_timeout(Duration::from_millis(100)).is_err(), "nobody has read it yet");
        assert_eq!(text_of(&board), "[이름2]");
        assert!(heard.recv_timeout(Duration::from_secs(1)).is_ok());
        assert_eq!(text_of(&board), "[이름2]", "some programs read it twice");
        put_back(&board, &before, ours);
        assert_eq!(text_of(&board), "새로 복사한 글");
    }
}
