// Cut the main subject out of a photo with the Mac's own Vision framework (macOS 14+): free, on-device, no model
// licence to track. Writes a PNG with a transparent background, cropped to the subject plus a margin.
//   swift cli/cutout.swift <in.jpg|png> <out.png> [margin=0.04]
import AppKit
import CoreImage
import Vision

let args = CommandLine.arguments
guard args.count >= 3 else { FileHandle.standardError.write("usage: cutout.swift <in> <out.png> [margin]\n".data(using: .utf8)!); exit(2) }
let margin = args.count > 3 ? Double(args[3]) ?? 0.04 : 0.04
guard let input = CIImage(contentsOf: URL(fileURLWithPath: args[1])) else { FileHandle.standardError.write("cannot read \(args[1])\n".data(using: .utf8)!); exit(1) }

let handler = VNImageRequestHandler(ciImage: input)
let request = VNGenerateForegroundInstanceMaskRequest()
do { try handler.perform([request]) } catch { FileHandle.standardError.write("vision failed: \(error)\n".data(using: .utf8)!); exit(1) }
guard let result = request.results?.first, !result.allInstances.isEmpty else {
  FileHandle.standardError.write("no subject found\n".data(using: .utf8)!); exit(3)
}
let maskBuffer = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
let mask = CIImage(cvPixelBuffer: maskBuffer)
let clear = CIImage(color: .clear).cropped(to: input.extent)
let blend = CIFilter(name: "CIBlendWithMask", parameters: [kCIInputImageKey: input, kCIInputBackgroundImageKey: clear, kCIInputMaskImageKey: mask])!
var out = blend.outputImage!

// Crop to the subject's bounds (from the mask) plus a margin.
let ctx = CIContext()
if let cg = ctx.createCGImage(mask, from: mask.extent) {
  let w = cg.width, h = cg.height
  var data = [UInt8](repeating: 0, count: w * h)
  let space = CGColorSpaceCreateDeviceGray()
  if let bm = CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: space, bitmapInfo: 0) {
    bm.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    var minX = w, minY = h, maxX = 0, maxY = 0
    for y in 0..<h { for x in 0..<w where data[y * w + x] > 40 { minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y) } }
    if maxX > minX && maxY > minY {
      let m = Int(Double(max(w, h)) * margin)
      // CGContext rows run top-down here; CIImage y runs bottom-up.
      let r = CGRect(x: max(0, minX - m), y: max(0, h - maxY - 1 - m), width: min(w, maxX + m) - max(0, minX - m), height: min(h, maxY + m) - max(0, minY - m))
      out = out.cropped(to: r)
    }
  }
}
guard let cgOut = ctx.createCGImage(out, from: out.extent) else { exit(1) }
let rep = NSBitmapImageRep(cgImage: cgOut)
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
print("\(args[2]) \(cgOut.width)x\(cgOut.height)")
