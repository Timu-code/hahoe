//! What a Wayland desktop gives a program only once the user has allowed it: the two shortcuts, and the keys to press
//! Ctrl+V with. Both are asked for at its portals (xdg-desktop-portal), over D-Bus. The clipboard needs none on GNOME,
//! which hands it to X11 programs as well (clipboard.rs).

use super::ei::Keys;
use serde::Serialize;
use std::{
    collections::HashMap,
    error::Error,
    fs::{self, OpenOptions},
    io::{self, Write},
    os::{
        fd::OwnedFd,
        unix::{fs::OpenOptionsExt, net::UnixStream},
    },
    path::PathBuf,
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant},
};
use zbus::{
    blocking::{Connection, Proxy},
    zvariant::{self, DynamicType, OwnedObjectPath, OwnedValue, Value},
    Message,
};

const DESKTOP: &str = "org.freedesktop.portal.Desktop";
const PATH: &str = "/org/freedesktop/portal/desktop";
/// The program by the name of its entry in the menu, which install.sh writes. Without one no shortcut is given.
const NAME: &str = "io.github.timu-code.hahoe";
/// The only device this program needs, by its bit
const KEYBOARD: u32 = 1;
/// The permission lasts until the user takes it back
const ALWAYS: u32 = 2;

type Options<'a> = HashMap<&'a str, Value<'a>>;
type Answer = HashMap<String, OwnedValue>;
/// The keys of the shortcuts by their names, "Ctrl+Alt+V". One that has none is left out.
pub type Chosen = HashMap<String, String>;

/// Why the desktop did not give what was asked for
#[derive(Debug)]
pub enum No {
    /// The user did not allow it
    Refused,
    Failed(String),
}

impl<E: Error> From<E> for No {
    fn from(error: E) -> No {
        No::Failed(error.to_string())
    }
}

/// There once `set_up` has found what is needed, which is only looked for on Wayland
static PORTAL: OnceLock<Portal> = OnceLock::new();

pub fn get() -> Option<&'static Portal> {
    PORTAL.get()
}

/// How often another program has come to the front, on Wayland
static MOVES: AtomicU32 = AtomicU32::new(0);

/// Another number than before says that the user has gone to another program, also when they are back by now
pub fn moves() -> u32 {
    MOVES.load(Ordering::SeqCst)
}

pub struct Portal {
    bus: Connection,
    /// The permission to press keys: what the desktop gave to show it next time, or nothing after the user said no
    kept: PathBuf,
    /// The session of the shortcuts, while they are on
    shortcuts: Mutex<Option<OwnedObjectPath>>,
    keyboard: Mutex<Option<Keyboard>>,
}

struct Keyboard {
    session: OwnedObjectPath,
    keys: Keys,
    used: Instant,
}

/// Looks for the portals of the desktop. `hear` is told the name of a shortcut each time it is pressed, and `follow` the
/// keys each time the user gives them others.
pub fn set_up(kept: PathBuf, hear: impl Fn(&str) + Send + 'static, follow: impl Fn(Chosen) + Send + 'static) -> Result<(), No> {
    let portal = Portal { bus: Connection::session()?, kept, shortcuts: Mutex::default(), keyboard: Mutex::default() };
    // Before anything else is asked for. Portals that do not know this go by how the program was started.
    let registry = Proxy::new(&portal.bus, DESKTOP, PATH, "org.freedesktop.host.portal.Registry")?;
    let _: zbus::Result<()> = registry.call("Register", &(NAME, Options::new()));

    let shortcuts = portal.interface("GlobalShortcuts")?;
    shortcuts.get_property::<u32>("version")?;
    // The first ones take keys one by one, and do not say which are down
    if portal.interface("RemoteDesktop")?.get_property::<u32>("version")? < 2 {
        return Err(No::Failed("the portal for keys is too old".into()));
    }
    let pressed = shortcuts.receive_signal("Activated")?;
    let changed = shortcuts.receive_signal("ShortcutsChanged")?;
    // GNOME tells every program, though not which one is in front now. It needs no permission.
    const SHELL: &str = "org.gnome.Shell.Introspect";
    let moved = Proxy::new(&portal.bus, SHELL, "/org/gnome/Shell/Introspect", SHELL)?.receive_signal("RunningApplicationsChanged")?;
    PORTAL.set(portal).map_err(|_| No::Failed("set up twice".into()))?;
    thread::spawn(move || listen(pressed, hear));
    thread::spawn(move || {
        for _ in moved {
            MOVES.fetch_add(1, Ordering::SeqCst);
        }
    });
    thread::spawn(move || {
        for signal in changed {
            let Ok((session, list)) = signal.body().deserialize::<(OwnedObjectPath, Vec<(String, Answer)>)>() else { continue };
            // Of the shortcuts that are on, not of ones that were turned off meanwhile
            if get().is_some_and(|portal| portal.shortcuts.lock().unwrap().as_ref() == Some(&session)) {
                follow(chosen(list));
            }
        }
    });
    Ok(())
}

/// The names are in front of the keys that were asked for (set_shortcuts)
fn chosen(list: Vec<(String, Answer)>) -> Chosen {
    let one = |(id, mut told): (String, Answer)| {
        let said = String::try_from(told.remove("trigger_description")?).ok()?;
        Some((id.split(' ').next()?.to_owned(), keys_in(&said)))
    };
    list.into_iter().filter_map(one).collect()
}

/// GNOME says the keys in a sentence of the user's language, "Press <Control><Alt>v": here as the page writes them, and
/// the first ones when there are two. Anything else is shown as it is said.
fn keys_in(said: &str) -> String {
    const HELD: [(&str, &str); 4] = [("Control", "Ctrl"), ("Alt", "Alt"), ("Shift", "Shift"), ("Super", "Super")];
    let mut rest = &said[said.find('<').unwrap_or(said.len())..];
    let mut held = vec![];
    while let Some((name, after)) = rest.strip_prefix('<').and_then(|rest| rest.split_once('>')) {
        held.push(name);
        rest = after;
    }
    let key: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
    let mut parts: Vec<_> = HELD.iter().filter(|(name, _)| held.contains(name)).map(|(_, name)| name.to_string()).collect();
    if held.is_empty() || parts.len() < held.len() || key.is_empty() {
        return said.to_owned();
    }
    parts.push(if key.len() == 1 { key.to_uppercase() } else { key });
    parts.join("+")
}

/// Until the connection ends
fn listen(pressed: impl Iterator<Item = Message>, hear: impl Fn(&str)) {
    let mut last: Option<(String, Instant)> = None;
    for signal in pressed {
        let Ok((_, id, _, _)) = signal.body().deserialize::<(OwnedObjectPath, String, u64, Answer)>() else { continue };
        // GNOME says it again and again while the keys are held, first after half a second
        let held = last.is_some_and(|(before, at)| before == id && at.elapsed() < Duration::from_secs(1));
        if !held {
            hear(id.split(' ').next().unwrap_or_default());
        }
        last = Some((id, Instant::now()));
    }
}

impl Portal {
    /// Turns these shortcuts on in the place of the ones before, or with none only turns those off. Each has a name,
    /// its keys ("Ctrl+Alt+V") and what it does. The desktop asks the user about the ones it does not know yet, who may
    /// choose other keys, and answers once they have. Returns the keys they have now.
    pub fn set_shortcuts(&self, wanted: &[(&str, &str, &str)]) -> Result<Chosen, No> {
        let mut now = self.shortcuts.lock().unwrap();
        if let Some(before) = now.take() {
            self.close(&before);
        }
        if wanted.is_empty() {
            return Ok(Chosen::new());
        }
        let shortcuts = self.interface("GlobalShortcuts")?;
        let session = self.open(&shortcuts)?;
        let list: Vec<_> = wanted
            .iter()
            .map(|(name, keys, what)| {
                // The desktop keeps the keys of an id, and does not look at a new proposal: other keys need another id
                (format!("{name} {keys}"), Options::from([("description", Value::from(*what)), ("preferred_trigger", trigger(keys).into())]))
            })
            .collect();
        let mut answer = match self.ask(&shortcuts, "BindShortcuts", Options::new(), |options| (&session, list, "", options)) {
            Ok(answer) => answer,
            Err(why) => {
                self.close(&session);
                return Err(why);
            }
        };
        *now = Some(session);
        let told = answer.remove("shortcuts").and_then(|list| Vec::<(String, Answer)>::try_from(list).ok());
        // A desktop that does not say them has given the ones it was asked for
        Ok(told.map_or_else(|| wanted.iter().map(|(name, keys, _)| (name.to_string(), keys.to_string())).collect(), chosen))
    }

    /// Asks the user whether this program may press keys, unless they have answered before
    pub fn ask_for_keys(&'static self) {
        if !self.kept.exists() {
            let _ = self.keys();
        }
    }

    /// Lets it be asked once more after a no
    pub fn forget_the_no(&self) {
        if self.refused() {
            let _ = fs::remove_file(&self.kept);
        }
    }

    fn refused(&self) -> bool {
        fs::metadata(&self.kept).is_ok_and(|kept| kept.len() == 0)
    }

    /// The keys while they are open, for the ones that only want to look
    pub fn open_keys(&self) -> Option<Keys> {
        self.keyboard.lock().unwrap().as_ref().map(|open| open.keys.clone())
    }

    /// The keys, opened if they are not. The desktop shows the user that a program has them, so they are closed again
    /// soon after the last use.
    pub fn keys(&'static self) -> Result<Keys, No> {
        let mut keyboard = self.keyboard.lock().unwrap();
        if let Some(open) = keyboard.as_mut().filter(|open| !open.keys.gone()) {
            open.used = Instant::now();
            return Ok(open.keys.clone());
        }
        *keyboard = None;
        if self.refused() {
            return Err(No::Refused);
        }
        let desktop = self.interface("RemoteDesktop")?;
        let session = self.open(&desktop)?;
        let (keys, again) = match self.start(&desktop, &session) {
            Ok(started) => started,
            Err(why) => {
                self.close(&session);
                if matches!(why, No::Refused) {
                    self.keep("")?;
                }
                return Err(why);
            }
        };
        *keyboard = Some(Keyboard { session, keys: keys.clone(), used: Instant::now() });
        // Allowed only this once it stays open, as the desktop would ask again before every paste
        if again {
            thread::spawn(move || self.close_when_idle());
        }
        Ok(keys)
    }

    /// Starts a session with a keyboard. Returns its keys, and whether the next one starts without asking the user.
    fn start(&self, desktop: &Proxy, session: &OwnedObjectPath) -> Result<(Keys, bool), No> {
        let mut options = Options::from([("types", KEYBOARD.into()), ("persist_mode", ALWAYS.into())]);
        let token = fs::read_to_string(&self.kept).unwrap_or_default();
        if !token.is_empty() {
            options.insert("restore_token", token.into());
        }
        self.ask(desktop, "SelectDevices", options, |options| (session, options))?;
        let mut answer = self.ask(desktop, "Start", Options::new(), |options| (session, "", options))?;
        let given = answer.remove("devices").and_then(|bits| u32::try_from(bits).ok()).unwrap_or(0);
        if given & KEYBOARD == 0 {
            return Err(No::Refused);
        }
        // The one shown is used up: each start gives another one for the next
        let token = answer.remove("restore_token").and_then(|token| String::try_from(token).ok());
        if let Some(token) = &token {
            self.keep(token)?;
        }
        let socket: zvariant::OwnedFd = desktop.call("ConnectToEIS", &(session, Options::new()))?;
        let socket = UnixStream::from(OwnedFd::from(socket));
        // It comes as one that returns at once when there is nothing to read
        socket.set_nonblocking(false)?;
        Ok((Keys::new(socket.try_clone()?, socket), token.is_some()))
    }

    fn close_when_idle(&self) {
        const IDLE: Duration = Duration::from_secs(5);
        loop {
            thread::sleep(Duration::from_secs(1));
            let mut keyboard = self.keyboard.lock().unwrap();
            match &*keyboard {
                Some(open) if open.used.elapsed() < IDLE => continue,
                Some(open) => self.close(&open.session),
                None => {}
            }
            *keyboard = None;
            return;
        }
    }

    /// Only this user may read it: who has it needs no permission of their own
    fn keep(&self, token: &str) -> io::Result<()> {
        if let Some(folder) = self.kept.parent() {
            fs::create_dir_all(folder)?;
        }
        OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&self.kept)?.write_all(token.as_bytes())
    }

    fn interface(&self, name: &str) -> zbus::Result<Proxy<'static>> {
        Proxy::new(&self.bus, DESKTOP, PATH, format!("org.freedesktop.portal.{name}"))
    }

    fn open(&self, portal: &Proxy) -> Result<OwnedObjectPath, No> {
        let options = Options::from([("session_handle_token", new_token().into())]);
        let mut answer = self.ask(portal, "CreateSession", options, |options| (options,))?;
        // A path, which every portal gives as a text
        let session = answer.remove("session_handle").ok_or_else(|| No::Failed("no session was made".into()))?;
        Ok(OwnedObjectPath::try_from(String::try_from(session)?)?)
    }

    fn close(&self, session: &OwnedObjectPath) {
        // It may be closed already, by the user or with the desktop
        let _ = Proxy::new(&self.bus, DESKTOP, session, "org.freedesktop.portal.Session").and_then(|session| session.call::<_, _, ()>("Close", &()));
    }

    /// Calls what answers later, since the user may be asked first. The answer is a signal of an object with a path that
    /// is known beforehand, so it is waited for before the call.
    fn ask<'a, B: Serialize + DynamicType>(&self, portal: &Proxy, what: &'static str, mut options: Options<'a>, body: impl FnOnce(Options<'a>) -> B) -> Result<Answer, No> {
        let me = self.bus.unique_name().map(|name| name.trim_start_matches(':').replace('.', "_")).unwrap_or_default();
        let token = new_token();
        let request = Proxy::new(&self.bus, DESKTOP, format!("{PATH}/request/{me}/{token}"), "org.freedesktop.portal.Request")?;
        let mut answers = request.receive_signal("Response")?;
        options.insert("handle_token", token.into());
        let _: OwnedObjectPath = portal.call(what, &body(options))?;
        let answer = answers.next().ok_or_else(|| No::Failed("the connection ended".into()))?;
        match answer.body().deserialize::<(u32, Answer)>()? {
            (0, results) => Ok(results),
            (1, _) => Err(No::Refused),
            (how, _) => Err(No::Failed(format!("{what} ended with {how}"))),
        }
    }
}

/// A part of a path that was not used before
fn new_token() -> String {
    static LAST: AtomicU32 = AtomicU32::new(0);
    format!("hahoe{}", LAST.fetch_add(1, Ordering::Relaxed))
}

/// "Ctrl+Alt+V" as the portals write it: CTRL+ALT+v
fn trigger(keys: &str) -> String {
    let mut parts: Vec<_> = keys.split('+').map(str::to_uppercase).collect();
    // A letter by the sign it writes alone. The names of other keys, such as F5, are as they are.
    if let Some(key) = parts.last_mut().filter(|key| key.len() == 1) {
        key.make_ascii_lowercase();
    }
    parts.join("+")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_keys_as_the_portals_do() {
        assert_eq!(trigger("Ctrl+Alt+V"), "CTRL+ALT+v");
        assert_eq!(trigger("Ctrl+Alt+Shift+F5"), "CTRL+ALT+SHIFT+F5");
        assert_eq!(trigger("Alt+Shift+1"), "ALT+SHIFT+1");
    }

    #[test]
    fn reads_the_keys_the_user_has_chosen() {
        assert_eq!(keys_in("Press <Control><Alt>v"), "Ctrl+Alt+V");
        assert_eq!(keys_in("<Control><Alt>v 키를 누르십시오"), "Ctrl+Alt+V");
        assert_eq!(keys_in("按 <Control><Shift><Alt>F5"), "Ctrl+Alt+Shift+F5");
        assert_eq!(keys_in("Press <Super>b or <Control><Alt>v"), "Super+B");
        // Keys that the page has no names for, or that nothing sets apart from the words
        assert_eq!(keys_in("Press <Hyper>b"), "Press <Hyper>b");
        assert_eq!(keys_in("Press F8"), "Press F8");
        assert_eq!(keys_in("Ctrl+Alt+V"), "Ctrl+Alt+V");
    }
}
