// The other program for keys.mjs on macOS: a window with a text, which it writes to the file it was started with
import AppKit

final class Target: NSObject, NSApplicationDelegate, NSTextViewDelegate {
    let window = NSWindow(contentRect: NSRect(x: 120, y: 300, width: 520, height: 240), styleMask: [.titled], backing: .buffered, defer: false)
    let text = NSTextView(frame: NSRect(x: 0, y: 0, width: 520, height: 240))

    func write(_ now: String) {
        try! now.write(toFile: CommandLine.arguments[1], atomically: true, encoding: .utf8)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        text.delegate = self
        text.isRichText = false
        text.font = .systemFont(ofSize: 16)
        window.title = "Target"
        window.contentView = text
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(text)
        NSApp.activate(ignoringOtherApps: true)
        write("ready")
    }

    func textDidChange(_ notification: Notification) {
        write(text.string)
    }
}

let app = NSApplication.shared
let target = Target()
app.delegate = target
app.setActivationPolicy(.regular)
// Command+V is an item of the menu: without one it does nothing
let edit = NSMenu(title: "Edit")
edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
let item = NSMenuItem()
item.submenu = edit
app.mainMenu = NSMenu()
app.mainMenu!.addItem(item)
app.run()
