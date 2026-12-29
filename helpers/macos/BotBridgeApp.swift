// The BotBridge icon at the top right of a Mac's screen, and its window.
import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  private var item: NSStatusItem!
  private var window: NSWindow?
  private var web: WKWebView!

  private var command: String? {
    if let given = ProcessInfo.processInfo.environment["BOTBRIDGE_COMMAND"] { return given }
    let beside = Bundle.main.bundleURL.deletingLastPathComponent()
    let installed = beside.appendingPathComponent("app/botbridge.cjs").path
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    let user = "\(home)/.local/bin/botbridge", shared = "/usr/local/bin/botbridge"
    let order = FileManager.default.fileExists(atPath: installed) ? [user, shared] : [shared, user]
    return order.first { FileManager.default.isExecutableFile(atPath: $0) }
  }

  func applicationDidFinishLaunching(_ note: Notification) {
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    item.button?.image = NSImage(systemSymbolName: "bubble.left.and.bubble.right", accessibilityDescription: "BotBridge")
    let menu = NSMenu()
    menu.addItem(withTitle: "Open BotBridge", action: #selector(show), keyEquivalent: "").target = self
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit BotBridge until next login", action: #selector(quit), keyEquivalent: "").target = self
    item.menu = menu

    // Copy, paste and close need a main menu, even though it is only seen while the window is open.
    let main = NSMenu(), app = NSMenuItem(), edit = NSMenuItem()
    app.submenu = NSMenu()
    app.submenu!.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    edit.submenu = NSMenu(title: "Edit")
    for (title, action, key) in [("Undo", "undo:", "z"), ("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
      edit.submenu!.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
    }
    main.items = [app, edit]
    NSApp.mainMenu = main
    if !CommandLine.arguments.contains("--background") { show() }
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
    show()
    return false
  }

  private func run(_ arguments: [String], done: @escaping (String?) -> Void) {
    guard let command else { return done(nil) }
    DispatchQueue.global().async {
      let task = Process(), pipe = Pipe()
      task.executableURL = URL(fileURLWithPath: command)
      task.arguments = arguments
      task.standardOutput = pipe
      task.standardError = FileHandle.nullDevice
      var text: String?
      if (try? task.run()) != nil {
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        if task.terminationStatus == 0 { text = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) }
      }
      DispatchQueue.main.async { done(text) }
    }
  }

  @objc private func show() {
    if let window, window.isVisible {
      window.makeKeyAndOrderFront(nil)
      return NSApp.activate(ignoringOtherApps: true)
    }
    run(["open", "--print"]) { [self] address in
      guard let address, let url = URL(string: address) else {
        let alert = NSAlert()
        alert.messageText = "BotBridge could not start"
        alert.informativeText = "Please install BotBridge again, then try once more."
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
        return
      }
      if window == nil {
        let settings = WKWebViewConfiguration()
        settings.websiteDataStore = .nonPersistent()
        web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = self
        let made = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 960, height: 660), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        made.title = "BotBridge"
        made.contentMinSize = NSSize(width: 420, height: 480)
        made.isReleasedWhenClosed = false
        made.appearance = NSAppearance(named: .aqua)
        made.contentView = web
        made.center()
        window = made
      }
      // A new code in the same address would not reload the page by itself.
      web.loadHTMLString("", baseURL: nil)
      web.load(URLRequest(url: url))
      window?.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
    }
  }

  func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let url = action.request.url
    decisionHandler(url?.host == "127.0.0.1" || url?.scheme == "about" ? .allow : .cancel)
  }

  @objc private func quit() {
    run(["stop"]) { _ in NSApp.terminate(nil) }
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
