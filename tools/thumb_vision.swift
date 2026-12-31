// Công cụ ảnh bìa chạy trên máy bằng Apple Vision (23/11/2026, Xưởng ảnh bìa). 0 đồng, không cần model ngoài.
//   thumb_vision faces <video> [bước giây=0.5]  → mỗi dòng 1 JSON {t, q, box:[x,y,w,h], eye, mouth, yaw, roll}
//        q = điểm chất lượng khuôn mặt của Vision (0–1: nét, sáng, nhìn thẳng); eye/mouth = độ mở (cao/rộng) tính từ landmarks
//   thumb_vision frame <video> <giây> <out.png>      → 1 khung hình đầy đủ (PNG)
//   thumb_vision cutout <ảnh> <out.png>              → tách người/chủ thể khỏi nền (PNG trong suốt), in {box} vùng chủ thể
//   thumb_vision faceimg <ảnh>                        → {faces: [[x,y,w,h]…]} khuôn mặt trong ảnh tĩnh
//   thumb_vision saliency <ảnh>                       → {grid: 16×9 mức chú ý 0–1, boxes} để biết vùng nào mắt người nhìn vào
// Toạ độ chuẩn hoá 0–1, gốc TRÊN TRÁI. Dịch: swiftc -O tools/thumb_vision.swift -o tools/thumb_vision
import AVFoundation
import AppKit
import CoreImage
import Foundation
import Vision

func out(_ o: Any) {
  if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) { print(s) }
  fflush(stdout)
}
func cg(_ path: String) -> CGImage? {
  guard let img = NSImage(contentsOfFile: path) else { return nil }
  return img.cgImage(forProposedRect: nil, context: nil, hints: nil)
}
func savePNG(_ im: CGImage, _ path: String) -> Bool {
  let rep = NSBitmapImageRep(cgImage: im)
  guard let d = rep.representation(using: .png, properties: [:]) else { return false }
  return (try? d.write(to: URL(fileURLWithPath: path))) != nil
}
func topLeft(_ b: CGRect) -> [Double] { [b.minX, 1 - b.maxY, b.width, b.height].map { Double($0) } }
func r3(_ x: Double) -> Double { (x * 1000).rounded() / 1000 }

// độ mở = chiều cao / chiều rộng của chùm điểm landmark
func openness(_ r: VNFaceLandmarkRegion2D?) -> Double {
  guard let p = r?.normalizedPoints, p.count > 2 else { return 0 }
  let xs = p.map { $0.x }, ys = p.map { $0.y }
  let w = (xs.max()! - xs.min()!), h = (ys.max()! - ys.min()!)
  return w > 0 ? Double(h / w) : 0
}

func faces(_ path: String, _ step: Double) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: path))
  let dur = CMTimeGetSeconds(asset.duration)
  let gen = AVAssetImageGenerator(asset: asset)
  gen.appliesPreferredTrackTransform = true
  gen.requestedTimeToleranceBefore = CMTime(seconds: 0.05, preferredTimescale: 600)
  gen.requestedTimeToleranceAfter = CMTime(seconds: 0.05, preferredTimescale: 600)
  gen.maximumSize = CGSize(width: 960, height: 960)
  var t = 0.0
  while t < dur {
    if let im = try? gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil) {
      let q = VNDetectFaceCaptureQualityRequest(), lm = VNDetectFaceLandmarksRequest()
      try? VNImageRequestHandler(cgImage: im, options: [:]).perform([q, lm])
      // khuôn mặt to nhất trong khung
      if let f = (lm.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width }) {
        let fq = (q.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width })
        let L = f.landmarks
        out(["t": r3(t), "q": r3(Double(fq?.faceCaptureQuality ?? 0)), "box": topLeft(f.boundingBox).map(r3),
             "eye": r3((openness(L?.leftEye) + openness(L?.rightEye)) / 2), "mouth": r3(openness(L?.innerLips)),
             "yaw": r3(Double(truncating: f.yaw ?? 0)), "roll": r3(Double(truncating: f.roll ?? 0)), "pitch": r3(Double(truncating: f.pitch ?? 0))])
      }
    }
    t += step
  }
}

func frame(_ path: String, _ t: Double, _ dst: String) {
  let gen = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: path)))
  gen.appliesPreferredTrackTransform = true
  gen.requestedTimeToleranceBefore = .zero
  gen.requestedTimeToleranceAfter = .zero
  guard let im = try? gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil), savePNG(im, dst) else {
    FileHandle.standardError.write("không lấy được khung\n".data(using: .utf8)!); exit(1)
  }
  out(["out": dst, "w": im.width, "h": im.height])
}

func cutout(_ path: String, _ dst: String) {
  guard let im = cg(path) else { exit(1) }
  let req = VNGenerateForegroundInstanceMaskRequest()
  let h = VNImageRequestHandler(cgImage: im, options: [:])
  guard (try? h.perform([req])) != nil, let r = req.results?.first else {
    FileHandle.standardError.write("không tìm thấy chủ thể\n".data(using: .utf8)!); exit(1)
  }
  guard let buf = try? r.generateMaskedImage(ofInstances: r.allInstances, from: h, croppedToInstancesExtent: false) else { exit(1) }
  let ci = CIImage(cvPixelBuffer: buf)
  let ctx = CIContext()
  guard let o = ctx.createCGImage(ci, from: ci.extent), savePNG(o, dst) else { exit(1) }
  // vùng chủ thể: quét kênh alpha của mặt nạ
  var box: [Double] = [0, 0, 1, 1]
  if let m = try? r.generateScaledMaskForImage(forInstances: r.allInstances, from: h) {
    CVPixelBufferLockBaseAddress(m, .readOnly)
    let w = CVPixelBufferGetWidth(m), hh = CVPixelBufferGetHeight(m), rb = CVPixelBufferGetBytesPerRow(m)
    let base = CVPixelBufferGetBaseAddress(m)!.assumingMemoryBound(to: Float32.self)
    var x0 = w, y0 = hh, x1 = 0, y1 = 0
    for y in stride(from: 0, to: hh, by: 2) {
      let row = base + y * rb / 4
      for x in stride(from: 0, to: w, by: 2) where row[x] > 0.5 { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
    }
    CVPixelBufferUnlockBaseAddress(m, .readOnly)
    if x1 > x0 { box = [Double(x0) / Double(w), Double(y0) / Double(hh), Double(x1 - x0) / Double(w), Double(y1 - y0) / Double(hh)].map(r3) }
  }
  out(["out": dst, "box": box])
}

func saliency(_ path: String) {
  guard let im = cg(path) else { exit(1) }
  let req = VNGenerateAttentionBasedSaliencyImageRequest()
  try? VNImageRequestHandler(cgImage: im, options: [:]).perform([req])
  guard let r = req.results?.first else { exit(1) }
  let m = r.pixelBuffer
  CVPixelBufferLockBaseAddress(m, .readOnly)
  let w = CVPixelBufferGetWidth(m), h = CVPixelBufferGetHeight(m), rb = CVPixelBufferGetBytesPerRow(m)
  let base = CVPixelBufferGetBaseAddress(m)!.assumingMemoryBound(to: Float32.self)
  var grid = [[Double]](repeating: [Double](repeating: 0, count: 16), count: 9)
  for gy in 0..<9 { for gx in 0..<16 {
    var s: Float32 = 0, n = 0
    for y in (gy * h / 9)..<max(gy * h / 9 + 1, (gy + 1) * h / 9) { let row = base + y * rb / 4
      for x in (gx * w / 16)..<max(gx * w / 16 + 1, (gx + 1) * w / 16) { s += row[x]; n += 1 } }
    grid[gy][gx] = r3(Double(s) / Double(max(n, 1)))
  } }
  CVPixelBufferUnlockBaseAddress(m, .readOnly)
  out(["grid": grid, "boxes": (r.salientObjects ?? []).map { topLeft($0.boundingBox).map(r3) }])
}

// khuôn mặt trong 1 ảnh tĩnh (ảnh bìa đã ghép): mặt to nhất trước
func faceimg(_ path: String) {
  guard let im = cg(path) else { exit(1) }
  let req = VNDetectFaceRectanglesRequest()
  try? VNImageRequestHandler(cgImage: im, options: [:]).perform([req])
  out(["faces": (req.results ?? []).sorted { $0.boundingBox.width > $1.boundingBox.width }.map { topLeft($0.boundingBox).map(r3) }])
}

let a = CommandLine.arguments
switch a.count > 1 ? a[1] : "" {
case "faces" where a.count >= 3: faces(a[2], a.count > 3 ? Double(a[3]) ?? 0.5 : 0.5)
case "frame" where a.count >= 5: frame(a[2], Double(a[3]) ?? 0, a[4])
case "cutout" where a.count >= 4: cutout(a[2], a[3])
case "saliency" where a.count >= 3: saliency(a[2])
case "faceimg" where a.count >= 3: faceimg(a[2])
default:
  FileHandle.standardError.write("dùng: thumb_vision faces|frame|cutout|saliency …\n".data(using: .utf8)!); exit(2)
}
