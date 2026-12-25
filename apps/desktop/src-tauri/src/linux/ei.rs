//! The keys of a Wayland desktop, once the user has allowed them: which ones like Ctrl and Alt are down, and presses
//! of our own. The portal (portal.rs) opens the connection, which speaks the EI protocol of libei.
//!
//! A message is the number of the object it is for (8 bytes), its whole length (4), which of the object's messages it is
//! (4), and its arguments. Object 0 is there from the start, the others are named in messages. Files that come along,
//! such as the layout of the keys, are left where they are: reading only the bytes drops them.

use std::{
    collections::HashMap,
    io::{self, ErrorKind, Read, Write},
    sync::{Arc, Condvar, Mutex},
    thread,
    time::{Duration, Instant},
};

/// What this program speaks. The desktop offers no mouse and no touches to one that does not know them.
const SPOKEN: [&str; 6] = ["ei_connection", "ei_callback", "ei_pingpong", "ei_seat", "ei_device", "ei_keyboard"];
/// The version of each of them, and of the protocol
const VERSION: u32 = 1;
/// Of a program that presses keys, not of one that listens to them
const SENDER: u32 = 2;
/// Shift, Ctrl, Alt, Super and AltGr by their bits. Caps Lock and Num Lock, 2 and 16, may stay down.
const HELD: u32 = 0b1110_1101;
/// How long after them the letter of a shortcut may still be down, which the desktop does not say
const LETTER: Duration = Duration::from_millis(150);
/// No message for a keyboard comes near this
const LONGEST: usize = 1 << 16;

enum Kind {
    Handshake,
    Connection,
    Seat,
    Device,
    /// The keys of the device with this number
    Keys(u64),
}

enum Is<'a> {
    Number(u32),
    Long(u64),
    Text(&'a str),
}

/// What the desktop has said so far
#[derive(Default)]
struct Told {
    /// The device it made for this program, and the keys on it
    device: u64,
    keys: u64,
    /// It takes keys now
    ready: bool,
    /// The number of the last thing said, which goes back with every press
    serial: u32,
    /// The bits of the keys that are down, whoever pressed them, and since when. Not every desktop says so before the
    /// first change.
    held: Option<(u32, Instant)>,
    gone: bool,
}

#[derive(Clone)]
pub struct Keys {
    to: Arc<Mutex<dyn Write + Send>>,
    told: Arc<(Mutex<Told>, Condvar)>,
}

impl Keys {
    /// Listens from here on, in a thread of its own that ends with the connection
    pub fn new(from: impl Read + Send + 'static, to: impl Write + Send + 'static) -> Keys {
        let keys = Keys { to: Arc::new(Mutex::new(to)), told: Default::default() };
        let listener = keys.clone();
        thread::spawn(move || {
            let _ = listener.listen(from);
            listener.tell(|told| (told.gone, told.ready) = (true, false));
        });
        keys
    }

    pub fn gone(&self) -> bool {
        self.told.0.lock().unwrap().gone
    }

    /// Waits until no key like Ctrl or Alt is down, and a little longer. False when one still is after this long.
    pub fn wait_until_released(&self, patience: Duration) -> bool {
        let start = Instant::now();
        let mut told = self.told.0.lock().unwrap();
        loop {
            match told.held {
                // Nothing more will be said, and a press will fail
                _ if told.gone => return true,
                Some((held, since)) if held & HELD == 0 && since.elapsed() >= LETTER => return true,
                // Nothing said for a while: nothing has changed since the shortcut was let go
                None if start.elapsed() >= patience.min(Duration::from_millis(500)) => return true,
                _ if start.elapsed() >= patience => return false,
                _ => told = self.told.1.wait_timeout(told, Duration::from_millis(50)).unwrap().0,
            }
        }
    }

    /// Presses these keys one after the other and lets them go the other way round, by their numbers in Linux.
    /// `now` is the clock of the system in microseconds.
    pub fn press(&self, keys: &[u32], now: impl Fn() -> u64) -> io::Result<()> {
        let (device, on, serial) = self.ready(Duration::from_secs(1))?;
        self.say(device, 1, &[Is::Number(serial), Is::Number(1)])?; // start_emulating
        for (key, down) in keys.iter().map(|key| (*key, 1)).chain(keys.iter().rev().map(|key| (*key, 0))) {
            self.say(on, 1, &[Is::Number(key), Is::Number(down)])?; // key
            self.say(device, 3, &[Is::Number(serial), Is::Long(now())])?; // frame
            // Some programs miss a key that is down for no time at all
            thread::sleep(Duration::from_millis(10));
        }
        self.say(device, 2, &[Is::Number(serial)]) // stop_emulating
    }

    /// The device, its keys and the last number, once it takes keys
    fn ready(&self, patience: Duration) -> io::Result<(u64, u64, u32)> {
        let start = Instant::now();
        let mut told = self.told.0.lock().unwrap();
        while !told.ready || told.keys == 0 {
            if told.gone || start.elapsed() >= patience {
                return Err(ErrorKind::NotConnected.into());
            }
            told = self.told.1.wait_timeout(told, Duration::from_millis(50)).unwrap().0;
        }
        Ok((told.device, told.keys, told.serial))
    }

    fn tell(&self, change: impl FnOnce(&mut Told)) {
        change(&mut self.told.0.lock().unwrap());
        self.told.1.notify_all();
    }

    fn say(&self, object: u64, what: u32, arguments: &[Is]) -> io::Result<()> {
        self.to.lock().unwrap().write_all(&message(object, what, arguments))
    }

    fn listen(&self, mut from: impl Read) -> io::Result<()> {
        let mut objects = HashMap::from([(0, Kind::Handshake)]);
        // What to ask the desktop for, to be given a keyboard
        let mut keyboard = 0;
        loop {
            let mut head = [0; 16];
            from.read_exact(&mut head)?;
            let mut head = &head[..];
            let (object, length, what) = (long(&mut head)?, number(&mut head)? as usize, number(&mut head)?);
            if !(16..=LONGEST).contains(&length) {
                return Err(ErrorKind::InvalidData.into());
            }
            let mut said = vec![0; length - 16];
            from.read_exact(&mut said)?;
            let said = &mut &said[..];
            match (objects.get(&object), what) {
                // Its version, and nothing more before ours
                (Some(Kind::Handshake), 0) => {
                    self.say(0, 0, &[Is::Number(VERSION)])?;
                    self.say(0, 2, &[Is::Number(SENDER)])?;
                    self.say(0, 3, &[Is::Text("Hahoe")])?;
                    for name in SPOKEN {
                        self.say(0, 4, &[Is::Text(name), Is::Number(VERSION)])?;
                    }
                    self.say(0, 1, &[])?; // finish
                }
                (Some(Kind::Handshake), 2) => {
                    let serial = number(said)?;
                    objects.insert(long(said)?, Kind::Connection);
                    self.tell(|told| told.serial = serial);
                }
                (Some(Kind::Connection), 0) => return Ok(()),
                (Some(Kind::Connection), 1) => drop(objects.insert(long(said)?, Kind::Seat)),
                // Asks whether this program still listens
                (Some(Kind::Connection), 3) => self.say(long(said)?, 0, &[Is::Long(0)])?,
                (Some(Kind::Seat), 2) => {
                    let bits = long(said)?;
                    if text(said)? == "ei_keyboard" {
                        keyboard = bits;
                    }
                }
                (Some(Kind::Seat), 3) => self.say(object, 1, &[Is::Long(keyboard)])?, // bind
                (Some(Kind::Seat), 4) => drop(objects.insert(long(said)?, Kind::Device)),
                (Some(Kind::Device), 0) => {
                    objects.remove(&object);
                    self.tell(|told| told.ready = told.ready && told.device != object);
                }
                (Some(Kind::Device), 5) => {
                    let part = long(said)?;
                    if text(said)? == "ei_keyboard" {
                        objects.insert(part, Kind::Keys(object));
                        self.tell(|told| (told.device, told.keys, told.ready) = (object, part, false));
                    }
                }
                (Some(Kind::Device), 7) => {
                    let serial = number(said)?;
                    self.tell(|told| (told.ready, told.serial) = (told.device == object, serial));
                }
                (Some(Kind::Device), 8) => {
                    let serial = number(said)?;
                    self.tell(|told| (told.ready, told.serial) = (told.ready && told.device != object, serial));
                }
                (Some(Kind::Keys(of)), 3) => {
                    let (of, serial, held) = (*of, number(said)?, number(said)?);
                    self.tell(|told| {
                        if told.device == of {
                            (told.serial, told.held) = (serial, Some((held, Instant::now())));
                        }
                    });
                }
                // Names, sizes and layouts
                _ => {}
            }
        }
    }
}

fn message(object: u64, what: u32, arguments: &[Is]) -> Vec<u8> {
    let mut all = vec![];
    for argument in arguments {
        match argument {
            Is::Number(n) => all.extend(n.to_ne_bytes()),
            Is::Long(n) => all.extend(n.to_ne_bytes()),
            // Ends with a zero, and is filled up to a multiple of 4
            Is::Text(text) => {
                all.extend((text.len() as u32 + 1).to_ne_bytes());
                all.extend(text.as_bytes());
                all.resize(all.len() + 4 - text.len() % 4, 0);
            }
        }
    }
    let head = [&object.to_ne_bytes()[..], &(all.len() as u32 + 16).to_ne_bytes(), &what.to_ne_bytes()].concat();
    [head, all].concat()
}

fn number(from: &mut &[u8]) -> io::Result<u32> {
    let mut bytes = [0; 4];
    from.read_exact(&mut bytes)?;
    Ok(u32::from_ne_bytes(bytes))
}

fn long(from: &mut &[u8]) -> io::Result<u64> {
    let mut bytes = [0; 8];
    from.read_exact(&mut bytes)?;
    Ok(u64::from_ne_bytes(bytes))
}

fn text(from: &mut &[u8]) -> io::Result<String> {
    let length = number(from)? as usize;
    let whole = from.get(..length.next_multiple_of(4)).ok_or(ErrorKind::UnexpectedEof)?;
    *from = &from[whole.len()..];
    Ok(String::from_utf8_lossy(&whole[..length.saturating_sub(1)]).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::pipe;

    const CONNECTION: u64 = 0xff00_0000_0000_0001;
    const SEAT: u64 = 0xff00_0000_0000_0002;
    const DEVICE: u64 = 0xff00_0000_0000_0003;
    const KEYS: u64 = 0xff00_0000_0000_0004;
    const PING: u64 = 0xff00_0000_0000_0005;
    const LATER: u64 = 0xff00_0000_0000_0010;

    /// The other end: a desktop that says what it is told to and checks what it hears
    struct Desktop(Box<dyn Read>, Option<Box<dyn Write>>);

    impl Desktop {
        fn say(&mut self, object: u64, what: u32, arguments: &[Is]) {
            self.1.as_mut().unwrap().write_all(&message(object, what, arguments)).unwrap();
        }
        fn hears(&mut self, object: u64, what: u32, arguments: &[Is]) {
            let expected = message(object, what, arguments);
            let mut heard = vec![0; expected.len()];
            self.0.read_exact(&mut heard).unwrap();
            assert_eq!(heard, expected);
        }
        /// Makes a keyboard, and says which keys are down when it does
        fn makes(&mut self, device: u64, keys: u64, held: Option<u32>) {
            self.say(SEAT, 4, &[Is::Long(device), Is::Number(1)]);
            self.say(device, 1, &[Is::Text("virtual keyboard")]);
            self.say(device, 2, &[Is::Number(1)]);
            self.say(device, 5, &[Is::Long(keys), Is::Text("ei_keyboard"), Is::Number(1)]);
            self.say(keys, 1, &[Is::Number(1), Is::Number(60_000)]);
            self.say(device, 6, &[]);
            self.say(device, 7, &[Is::Number(2)]);
            if let Some(held) = held {
                self.holds(keys, held);
            }
        }
        fn holds(&mut self, keys: u64, bits: u32) {
            self.say(keys, 3, &[Is::Number(3), Is::Number(bits), Is::Number(0), Is::Number(0), Is::Number(0)]);
            // Whether the program is still there. With its answer, everything before has been heard.
            self.say(CONNECTION, 3, &[Is::Long(PING), Is::Number(1)]);
            self.hears(PING, 0, &[Is::Long(0)]);
        }
    }

    fn meet() -> (Keys, Desktop) {
        let ((from, theirs), (hears, to)) = (pipe().unwrap(), pipe().unwrap());
        let keys = Keys::new(from, to);
        let mut desktop = Desktop(Box::new(hears), Some(Box::new(theirs)));
        desktop.say(0, 0, &[Is::Number(1)]);
        desktop.hears(0, 0, &[Is::Number(1)]);
        desktop.hears(0, 2, &[Is::Number(2)]);
        desktop.hears(0, 3, &[Is::Text("Hahoe")]);
        for name in SPOKEN {
            desktop.hears(0, 4, &[Is::Text(name), Is::Number(1)]);
        }
        desktop.hears(0, 1, &[]);
        desktop.say(0, 1, &[Is::Text("ei_callback"), Is::Number(1)]);
        desktop.say(0, 2, &[Is::Number(1), Is::Long(CONNECTION), Is::Number(1)]);
        desktop.say(CONNECTION, 1, &[Is::Long(SEAT), Is::Number(1)]);
        desktop.say(SEAT, 1, &[Is::Text("default")]);
        desktop.say(SEAT, 2, &[Is::Long(2), Is::Text("ei_pointer")]);
        desktop.say(SEAT, 2, &[Is::Long(32), Is::Text("ei_keyboard")]);
        desktop.say(SEAT, 3, &[]);
        desktop.hears(SEAT, 1, &[Is::Long(32)]);
        (keys, desktop)
    }

    #[test]
    fn waits_for_the_keys_and_presses_its_own() {
        let short = Duration::from_millis(100);
        let long = Duration::from_secs(5);
        let (keys, mut desktop) = meet();
        // Ctrl and Alt are still down from the shortcut
        desktop.makes(DEVICE, KEYS, Some(4 | 8));
        assert!(!keys.wait_until_released(short));
        desktop.holds(KEYS, 8);
        assert!(!keys.wait_until_released(short));
        // Num Lock may stay
        desktop.holds(KEYS, 16);
        assert!(keys.wait_until_released(long));

        let presses = |desktop: &mut Desktop, device, on, serial| {
            desktop.hears(device, 1, &[Is::Number(serial), Is::Number(1)]);
            for (key, down) in [(29, 1), (47, 1), (47, 0), (29, 0)] {
                desktop.hears(on, 1, &[Is::Number(key), Is::Number(down)]);
                desktop.hears(device, 3, &[Is::Number(serial), Is::Long(7)]);
            }
            desktop.hears(device, 2, &[Is::Number(serial)]);
        };
        keys.press(&[29, 47], || 7).unwrap();
        presses(&mut desktop, DEVICE, KEYS, 3);

        // Another layout of the keys: a new keyboard comes for the old one
        desktop.say(DEVICE, 0, &[Is::Number(4)]);
        desktop.makes(LATER, LATER + 1, Some(0));
        keys.press(&[29, 47], || 7).unwrap();
        presses(&mut desktop, LATER, LATER + 1, 3);

        // The user stopped it, with a key down
        desktop.holds(LATER + 1, 4);
        desktop.1 = None;
        assert!(keys.wait_until_released(long));
        assert!(keys.gone());
        assert!(keys.press(&[29, 47], || 7).is_err());
    }

    #[test]
    fn takes_silence_for_keys_that_are_up() {
        let (keys, mut desktop) = meet();
        desktop.makes(DEVICE, KEYS, None);
        assert!(keys.wait_until_released(Duration::from_secs(3)));
    }

    #[test]
    fn ends_with_a_message_that_makes_no_sense() {
        let (keys, mut desktop) = meet();
        desktop.makes(DEVICE, KEYS, Some(4));
        desktop.1.as_mut().unwrap().write_all(&[0xff; 16]).unwrap();
        assert!(keys.wait_until_released(Duration::from_secs(5)));
        assert!(keys.gone());
        assert!(keys.press(&[29], || 7).is_err());
    }
}
