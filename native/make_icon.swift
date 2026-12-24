// Draws the 1024px app icon: a white knight on a green board-tile squircle.
import AppKit
let size: CGFloat = 1024
let img = NSImage(size: NSSize(width: size, height: size))
img.lockFocus()
let rect = NSRect(x: 100, y: 100, width: 824, height: 824)
let path = NSBezierPath(roundedRect: rect, xRadius: 185, yRadius: 185)
NSGradient(starting: NSColor(red: 0.55, green: 0.76, blue: 0.33, alpha: 1), ending: NSColor(red: 0.33, green: 0.53, blue: 0.19, alpha: 1))!.draw(in: path, angle: -90)
// subtle checker
NSGraphicsContext.current?.saveGraphicsState(); path.addClip()
NSColor(white: 1, alpha: 0.07).setFill()
for i in 0..<4 { for j in 0..<4 where (i + j) % 2 == 0 { NSRect(x: 100 + CGFloat(i) * 206, y: 100 + CGFloat(j) * 206, width: 206, height: 206).fill() } }
NSGraphicsContext.current?.restoreGraphicsState()
let shadow = NSShadow(); shadow.shadowColor = NSColor(white: 0, alpha: 0.35); shadow.shadowOffset = NSSize(width: 0, height: -14); shadow.shadowBlurRadius = 24
let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 640), .foregroundColor: NSColor.white, .shadow: shadow]
let s = NSAttributedString(string: "♞", attributes: attrs); let b = s.size()
s.draw(at: NSPoint(x: (size - b.width) / 2, y: (size - b.height) / 2 + 10))
img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
