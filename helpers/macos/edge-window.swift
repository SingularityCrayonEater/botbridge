import CoreGraphics
import Foundation

// Print the window id of the front on-screen Microsoft Edge window.
// Exit 1 if none is found. Callers must not fall back to a whole-screen capture.

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
guard let info = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else {
    fputs("window list unavailable\n", stderr)
    exit(1)
}

for window in info {
    let owner = window[kCGWindowOwnerName as String] as? String ?? ""
    let layer = window[kCGWindowLayer as String] as? Int ?? -1
    let number = window[kCGWindowNumber as String] as? Int
    if owner == "Microsoft Edge" && layer == 0, let number {
        print(number)
        exit(0)
    }
}

fputs("no front Microsoft Edge window\n", stderr)
exit(1)
