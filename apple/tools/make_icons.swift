// Renders every app icon layer the Apple platforms need from one design: a white knight on a green checkered tile.
//   swiftc -O -o build/make_icons apple/tools/make_icons.swift -framework AppKit && build/make_icons <outdir>
import AppKit

let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "build/icons")
try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
let green1 = NSColor(red: 0.55, green: 0.76, blue: 0.33, alpha: 1), green2 = NSColor(red: 0.27, green: 0.47, blue: 0.16, alpha: 1)

func render(_ w: Int, _ h: Int, _ name: String, opaque: Bool = true, draw: (CGRect) -> Void) {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    if opaque { NSColor.black.setFill(); CGRect(x: 0, y: 0, width: w, height: h).fill() }
    draw(CGRect(x: 0, y: 0, width: w, height: h))
    NSGraphicsContext.restoreGraphicsState()
    let url = out.appendingPathComponent(name + ".png")
    try! rep.representation(using: .png, properties: [:])!.write(to: url)
    if opaque {   // App icons must not carry an alpha channel: round-trip through JPEG (max quality) to drop it
        let jpg = out.appendingPathComponent(name + ".jpg")
        for args in [["-s", "format", "jpeg", "-s", "formatOptions", "100", url.path, "--out", jpg.path], ["-s", "format", "png", jpg.path, "--out", url.path]] {
            let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/sips"); p.arguments = args; p.standardOutput = FileHandle.nullDevice; try! p.run(); p.waitUntilExit()
        }
        try? FileManager.default.removeItem(at: jpg)
    }
}
func background(_ r: CGRect, clip: NSBezierPath? = nil) {
    let p = clip ?? NSBezierPath(rect: r)
    NSGradient(starting: green1, ending: green2)!.draw(in: p, angle: -90)
    NSGraphicsContext.saveGraphicsState(); p.addClip()
    let cell = min(r.width, r.height) / 4
    NSColor(white: 1, alpha: 0.07).setFill()
    var x = r.midX - cell * 8, i = 0
    while x < r.maxX { var y = r.midY - cell * 8, j = 0; while y < r.maxY { if (i + j) % 2 == 0 { CGRect(x: x, y: y, width: cell, height: cell).fill() }; y += cell; j += 1 }; x += cell; i += 1 }
    NSGraphicsContext.restoreGraphicsState()
}
func knight(_ r: CGRect, scale: CGFloat = 0.62, dy: CGFloat = 0.01) {
    let shadow = NSShadow(); shadow.shadowColor = NSColor(white: 0, alpha: 0.35); shadow.shadowOffset = NSSize(width: 0, height: -r.height * 0.014); shadow.shadowBlurRadius = r.height * 0.024
    let fs = min(r.width, r.height) * scale
    let s = NSAttributedString(string: "♞", attributes: [.font: NSFont.systemFont(ofSize: fs), .foregroundColor: NSColor.white, .shadow: shadow])
    let b = s.size(); s.draw(at: NSPoint(x: r.midX - b.width / 2, y: r.midY - b.height / 2 + r.height * dy))
}
// iOS / iPadOS / watchOS / App Store: full bleed, the system masks it.
render(1024, 1024, "full_1024") { r in background(r); knight(r, scale: 0.78) }
// macOS: the classic squircle on transparent.
render(1024, 1024, "mac_1024", opaque: false) { r in
    let p = NSBezierPath(roundedRect: r.insetBy(dx: 100, dy: 100), xRadius: 185, yRadius: 185); background(r, clip: p)
    knight(r.insetBy(dx: 100, dy: 100), scale: 0.78)
}
// tvOS layered icon (back + front) and top shelf.
for (w, h, tag) in [(400, 240, "tv_small"), (800, 480, "tv_small@2x"), (1280, 768, "tv_large")] {
    render(w, h, tag + "_back") { r in background(r) }
    render(w, h, tag + "_front", opaque: false) { r in knight(r, scale: 0.8) }
}
for (w, h, tag) in [(1920, 720, "topshelf"), (3840, 1440, "topshelf@2x"), (2320, 720, "topshelf_wide"), (4640, 1440, "topshelf_wide@2x")] {
    render(w, h, tag) { r in
        background(r)
        let fs = r.height * 0.28
        let t = NSAttributedString(string: "♞  Chess", attributes: [.font: NSFont.systemFont(ofSize: fs, weight: .heavy), .foregroundColor: NSColor.white])
        let b = t.size(); t.draw(at: NSPoint(x: r.midX - b.width / 2, y: r.midY - b.height / 2))
    }
}
// visionOS: back + front layers (1024², front transparent).
render(1024, 1024, "vision_back") { r in background(r) }
render(1024, 1024, "vision_front", opaque: false) { r in knight(r, scale: 0.7) }
print("icons → \(out.path)")
