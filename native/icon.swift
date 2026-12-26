// Draws the app icon: two robots who work together.
import AppKit
let out = CommandLine.arguments[1]
func c(_ h: Int) -> NSColor { NSColor(srgbRed: CGFloat(h >> 16) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }
func draw(_ px: Int, _ name: String) {
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r); let t = NSAffineTransform(); t.scale(by: CGFloat(px) / 1024); t.concat()
  func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ k: CGFloat, _ f: Int) { c(f).setFill(); NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: k, yRadius: k).fill() }
  /* measured on the same 64 field as web/icon.svg, with y going up */
  func part(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ k: CGFloat, _ f: Int) { let u: CGFloat = 824 / 64; box(100 + x * u, 100 + (64 - y - h) * u, w * u, h * u, k * u, f) }
  let night = 0x23262b, face = 0x14171c, orange = 0xff8a4c
  part(0, 0, 64, 64, 15, night)
  part(40.4, 8.4, 5.2, 5.2, 2.6, orange); part(41.9, 11, 2.2, 8, 0, orange); part(29, 17, 26, 26, 9, orange); part(34, 23, 18, 11, 5.5, face); part(39.5, 25.7, 3, 5.6, 1.5, 0xffffff); part(45.5, 25.7, 3, 5.6, 1.5, 0xffffff)
  part(7, 23.5, 34, 34, 12, night); part(9.5, 26, 29, 29, 10, 0x6f80ff); part(13, 33, 22, 13.5, 6.7, face); part(18, 36.3, 3.8, 7, 1.9, 0xffffff); part(26.2, 36.3, 3.8, 7, 1.9, 0xffffff)
  NSGraphicsContext.restoreGraphicsState(); try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
}
for s in [32, 64, 128, 256, 512, 1024] { draw(s, "\(s)") }
