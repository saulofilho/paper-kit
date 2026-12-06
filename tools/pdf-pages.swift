// Render a PDF's pages to PNG (to look at them), print its text, or find empty space.
// Usage: swift tools/pdf-pages.swift <file.pdf> <out-dir> [scale]   -> out-dir/page-N.png
//        swift tools/pdf-pages.swift <file.pdf> --text                -> the text, page by page
//        swift tools/pdf-pages.swift <file.pdf> --gaps [percent]      -> pages with empty space
// --gaps looks at each column of each page (the two halves when the page has a gutter, else the
// whole width) and reports blank space at the foot of a page that is not the last, and blank bands inside
// the text, larger than percent (default 12) of the text area's height. That is how a figure too tall
// for the space left looks: it moves to the next page and leaves the bottom of this one empty.
// Page numbers in the margins are ignored. Exits 1 if anything is reported.
// macOS only (PDFKit); no poppler needed.
import PDFKit
import AppKit

let args = CommandLine.arguments
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
    print("usage: swift tools/pdf-pages.swift <file.pdf> <out-dir> [scale] | --text | --gaps [percent]"); exit(2)
}
if args[2] == "--text" {
    for i in 0..<doc.pageCount { print("=== page \(i + 1)"); print(doc.page(at: i)?.string ?? "") }
    exit(0)
}

// Ink rows of one page, per half: rows[y] for the left and the right half (y from the top, 1 pt per row).
struct Ink { var left: [Bool]; var right: [Bool]; var any: [Bool]; var twoColumns: Bool; let w: Int; let h: Int }
func ink(_ page: PDFPage) -> Ink {
    let r = page.bounds(for: .mediaBox)
    let w = Int(r.width), h = Int(r.height)
    var px = [UInt8](repeating: 255, count: w * h)
    let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
                        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    ctx.setFillColor(gray: 1, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    page.draw(with: .mediaBox, to: ctx)
    var left = [Bool](repeating: false, count: h), right = left
    var both = 0, gutter = 0   // rows with ink in both halves, and those with a blank strip at the centre
    for y in 0..<h {   // the bitmap's first row is the page's top
        let row = y * w
        var l = 0, rr = 0, mid = 0
        for x in 0..<w where px[row + x] < 200 {
            if x < w / 2 { l += 1 } else { rr += 1 }
            if abs(x - w / 2) <= 6 { mid += 1 }
        }
        left[y] = l > 0; right[y] = rr > 0
        if l > 0 && rr > 0 { both += 1; if mid == 0 { gutter += 1 } }
    }
    // Two columns when most lines that reach both halves leave the centre blank (a gutter).
    return Ink(left: left, right: right, any: zip(left, right).map { $0 || $1 },
               twoColumns: both > 0 && Double(gutter) / Double(both) > 0.6, w: w, h: h)
}
// Bands of ink rows: (start, end) with gaps of at least `join` blank rows between them.
func bands(_ rows: [Bool], join: Int = 6) -> [(Int, Int)] {
    var out: [(Int, Int)] = []; var y = 0
    while y < rows.count {
        if !rows[y] { y += 1; continue }
        var e = y
        while e + 1 < rows.count {
            var k = e + 1
            while k < rows.count && !rows[k] && k - e <= join { k += 1 }
            if k < rows.count && rows[k] && k - e <= join { e = k } else { break }
        }
        out.append((y, e)); y = e + 1
    }
    return out
}

if args[2] == "--gaps" {
    let limit = (args.count > 3 ? Double(args[3]) : nil) ?? 12
    var pages: [Ink] = []
    for i in 0..<doc.pageCount { pages.append(ink(doc.page(at: i)!)) }
    // The text area: drop a page number (a small band in the top or bottom 9% of the page) from each page.
    func content(_ p: Ink) -> (Int, Int)? {
        var b = bands(p.any)
        if let f = b.first, f.1 < p.h * 9 / 100, f.1 - f.0 < 14 { b.removeFirst() }
        if let l = b.last, l.0 > p.h * 91 / 100, l.1 - l.0 < 14 { b.removeLast() }
        guard let f = b.first, let l = b.last else { return nil }
        return (f.0, l.1)
    }
    let boxes = pages.compactMap(content)
    guard let top = boxes.map({ $0.0 }).min(), let bottom = boxes.map({ $0.1 }).max(), bottom > top else {
        print("no text found"); exit(2)
    }
    let height = Double(bottom - top)
    var found = 0
    for (i, p) in pages.enumerated() {
        let last = i == pages.count - 1
        var notes: [String] = []
        let zones = p.twoColumns ? [("left", p.left), ("right", p.right)] : [("page", p.any)]
        for (name, rows) in zones {
            let inArea = rows.enumerated().map { $0.offset >= top && $0.offset <= bottom && $0.element }
            let b = bands(inArea)
            guard let lastBand = b.last else { if !last { notes.append("\(name) half empty") }; continue }
            let foot = Double(bottom - lastBand.1) / height * 100
            if !last && foot > limit { notes.append(String(format: "%@: %.0f%% blank at the foot", name, foot)) }
            for (a, c) in zip(b, b.dropFirst()) {
                let gap = Double(c.0 - a.1) / height * 100
                if gap > limit { notes.append(String(format: "%@: %.0f%% blank band %.0f%% down the page", name, gap, Double(a.1) / Double(p.h) * 100)) }
            }
        }
        // both halves blank at the same height: one full-width gap, say it once
        if notes.count == 2, notes.allSatisfy({ $0.contains("at the foot") }) {
            let l = notes[0].split(separator: " ")[1], r = notes[1].split(separator: " ")[1]
            notes = ["\(l == r ? String(l) : "\(l) / \(r)") blank at the foot of both columns"]
        }
        if !notes.isEmpty { found += 1; print("page \(i + 1): " + notes.joined(separator: "; ")) }
    }
    print(found == 0 ? "\(pages.count) pages, no gaps over \(Int(limit))% of the text area" : "\(found) of \(pages.count) pages with gaps over \(Int(limit))%")
    exit(found == 0 ? 0 : 1)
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
