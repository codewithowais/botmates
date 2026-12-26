// Turns web/icon.svg into the pictures of the app icon, with the margin macOS expects.
import AppKit
let out = CommandLine.arguments[1]
guard let art = NSImage(contentsOfFile: CommandLine.arguments[2]) else { fatalError("The icon could not be read.") }
for px in [32, 64, 128, 256, 512, 1024] {
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!, k = CGFloat(px) / 1024
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
  art.draw(in: NSRect(x: 100 * k, y: 100 * k, width: 824 * k, height: 824 * k)); NSGraphicsContext.restoreGraphicsState()
  try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(px).png"))
}
