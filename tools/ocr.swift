// ocr <img>... → mỗi dòng 1 JSON: {"f": path, "lines": [{"t": text, "c": conf, "b": [x,y,w,h]}]} (toạ độ chuẩn hoá, gốc trên trái)
import Foundation
import Vision
import AppKit
// Ngôn ngữ nhận chữ: biến môi trường OCR_LANGS (vd "zh-Hans,en-US" cho dự án tiếng Trung); mặc định Anh + Việt.
let langs = (ProcessInfo.processInfo.environment["OCR_LANGS"] ?? "en-US,vi-VN").split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces) }
for path in CommandLine.arguments.dropFirst() {
  var out: [[String: Any]] = []
  if let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = true
    req.recognitionLanguages = langs
    // Vision lỗi nhất thời thì thử lại, lần cuối chỉ dùng CPU; vẫn lỗi thì thoát mã 1, KHÔNG trả về "không có chữ" (20/12: lỗi bị nuốt làm lọt tên).
    var ok = false
    for lan in 0..<4 where !ok {
      if lan == 3 { req.usesCPUOnly = true }
      do { try VNImageRequestHandler(cgImage: cg, options: [:]).perform([req]); ok = true }
      catch { FileHandle.standardError.write("ocr lỗi lần \(lan + 1) \(path): \(error)\n".data(using: .utf8)!); Thread.sleep(forTimeInterval: 1) }
    }
    if !ok { exit(1) }
    for o in req.results ?? [] {
      guard let c = o.topCandidates(1).first else { continue }
      let b = o.boundingBox
      out.append(["t": c.string, "c": Double(c.confidence), "b": [b.minX, 1 - b.maxY, b.width, b.height]])
    }
  }
  let d = try! JSONSerialization.data(withJSONObject: ["f": path, "lines": out])
  print(String(data: d, encoding: .utf8)!)
}
