// Đọc danh sách ảnh (mỗi dòng 1 đường dẫn) từ stdin → mỗi dòng 1 JSON: mặt to nhất (khung, góc cúi/xoay), độ mở mắt, số khớp ngón tay nằm trong nửa dưới mặt.
// Dựng: swiftc -O tools/soat_mat.swift -o tools/soat_mat   (tools/soat_cat.py tự dựng khi thiếu)
import Foundation
import Vision
import ImageIO
func open(_ r: VNFaceLandmarkRegion2D?) -> Double {
  guard let p = r?.normalizedPoints, p.count > 3 else { return -1 }
  let xs = p.map { Double($0.x) }, ys = p.map { Double($0.y) }
  let w = xs.max()! - xs.min()!, h = ys.max()! - ys.min()!
  return w > 0 ? h / w : -1
}
while let path = readLine() {
  autoreleasepool {
    var o: [String: Any] = ["f": path]
    if let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(s, 0, nil) {
      let face = VNDetectFaceLandmarksRequest(), rect = VNDetectFaceRectanglesRequest(), hand = VNDetectHumanHandPoseRequest()
      hand.maximumHandCount = 2
      try? VNImageRequestHandler(cgImage: img, options: [:]).perform([rect, face, hand])
      let big = { (a: VNFaceObservation, b: VNFaceObservation) in a.boundingBox.width < b.boundingBox.width }
      if let f = (face.results ?? []).max(by: big) {
        let b = f.boundingBox
        o["x"] = b.minX; o["y"] = b.minY; o["w"] = b.width; o["h"] = b.height
        if let r = (rect.results ?? []).max(by: big) { o["pitch"] = r.pitch?.doubleValue ?? 0; o["yaw"] = r.yaw?.doubleValue ?? 0 }
        o["eye"] = max(open(f.landmarks?.leftEye), open(f.landmarks?.rightEye))
        // miệng rộng / khoảng cách 2 mắt (không phụ thuộc cỡ khung mặt): cười thì rộng ra
        if let m = f.landmarks?.outerLips?.normalizedPoints, let l = f.landmarks?.leftEye?.normalizedPoints, let k = f.landmarks?.rightEye?.normalizedPoints, !m.isEmpty, !l.isEmpty, !k.isEmpty {
          let tb = { (q: [CGPoint]) in q.map { Double($0.x) }.reduce(0, +) / Double(q.count) }
          let xs = m.map { Double($0.x) }
          o["mieng"] = (xs.max()! - xs.min()!) / max(0.01, abs(tb(k) - tb(l)))
        }
        var n = 0
        for h in hand.results ?? [] {
          for (_, p) in (try? h.recognizedPoints(.all)) ?? [:] where p.confidence > 0.3 {
            let u = (p.location.x - b.minX) / b.width, v = (p.location.y - b.minY) / b.height
            if u > 0.12 && u < 0.88 && v > 0.04 && v < 0.5 { n += 1 }
          }
        }
        o["tay"] = n
      }
    }
    if let d = try? JSONSerialization.data(withJSONObject: o) { print(String(data: d, encoding: .utf8)!); fflush(stdout) }
  }
}
