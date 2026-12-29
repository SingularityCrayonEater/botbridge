import CoreGraphics
import Foundation

// Usage: front-window <app name or ""> [apps to skip...]
// Prints "<window id><tab><app name>" for the front ordinary window. Never falls back to the whole screen.
// Exit codes: 1 no window, 3 the Mac has not allowed screen recording.

let wanted = CommandLine.arguments.count > 1 ? CommandLine.arguments[1].lowercased() : ""
let skip = Set(CommandLine.arguments.dropFirst(2).map { $0.lowercased() })

if !CGPreflightScreenCaptureAccess() {
    CGRequestScreenCaptureAccess()
    exit(3)
}

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
for window in CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? [] {
    guard window[kCGWindowLayer as String] as? Int == 0,
          let number = window[kCGWindowNumber as String] as? Int,
          let owner = window[kCGWindowOwnerName as String] as? String,
          let bounds = window[kCGWindowBounds as String] as? [String: Any],
          (bounds["Width"] as? Double ?? 0) > 120, (bounds["Height"] as? Double ?? 0) > 120
    else { continue }
    let name = owner.lowercased()
    if wanted.isEmpty ? skip.contains(name) : !name.contains(wanted) { continue }
    print("\(number)\t\(owner)")
    exit(0)
}
exit(1)
