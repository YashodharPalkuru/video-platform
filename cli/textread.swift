// Text on frames, read by macOS Vision: for each PNG/JPEG given, one JSON line
//   {"file": "...", "lines": [{"text": "...", "h": 0.041, "x": 0.12, "y": 0.80, "w": 0.30}]}
// h/x/y/w are shares of the frame (Vision's normalised box, origin bottom-left). Used by `vp film --text`
// (cli/film.ts) to count text layers per frame and the smallest text, so "too much text" is measured, not guessed.
import Foundation
import Vision
import AppKit

let files = CommandLine.arguments.dropFirst()
if files.isEmpty { FileHandle.standardError.write("usage: textread frame.png...\n".data(using: .utf8)!); exit(2) }
for f in files {
  guard let img = NSImage(contentsOfFile: f), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("{\"file\": \"\(f)\", \"error\": \"unreadable\"}"); continue
  }
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = false
  req.minimumTextHeight = 0
  try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
  var lines: [[String: Any]] = []
  for o in req.results ?? [] {
    guard let t = o.topCandidates(1).first, t.confidence >= 0.4 else { continue }
    let b = o.boundingBox
    lines.append(["text": t.string, "h": Double(b.height), "x": Double(b.minX), "y": Double(b.minY), "w": Double(b.width)])
  }
  let data = try! JSONSerialization.data(withJSONObject: ["file": f, "lines": lines])
  print(String(data: data, encoding: .utf8)!)
}
