// Render a PDF's pages to PNG (to look at them), or print its text.
// Usage: swift tools/pdf-pages.swift <file.pdf> <out-dir> [scale]   -> out-dir/page-N.png
//        swift tools/pdf-pages.swift <file.pdf> --text                -> the text, page by page
// macOS only (PDFKit); no poppler needed.
import PDFKit
import AppKit

let args = CommandLine.arguments
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
    print("usage: swift tools/pdf-pages.swift <file.pdf> <out-dir> [scale] | --text"); exit(2)
}
if args[2] == "--text" {
    for i in 0..<doc.pageCount { print("=== page \(i + 1)"); print(doc.page(at: i)?.string ?? "") }
    exit(0)
}
let scale = CGFloat(args.count > 3 ? Double(args[3]) ?? 1.6 : 1.6)
try? FileManager.default.createDirectory(atPath: args[2], withIntermediateDirectories: true)
for i in 0..<doc.pageCount {
    let p = doc.page(at: i)!
    let r = p.bounds(for: .mediaBox)
    let img = NSImage(size: NSSize(width: r.width * scale, height: r.height * scale))
    img.lockFocus()
    NSColor.white.set(); NSRect(x: 0, y: 0, width: r.width * scale, height: r.height * scale).fill()
    let ctx = NSGraphicsContext.current!.cgContext
    ctx.scaleBy(x: scale, y: scale)
    p.draw(with: .mediaBox, to: ctx)
    img.unlockFocus()
    let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(args[2])/page-\(i + 1).png"))
}
print("\(doc.pageCount) pages -> \(args[2])")
