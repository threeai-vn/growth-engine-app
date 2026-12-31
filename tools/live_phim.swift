// Phím tắt Bàn live chạy ở mọi ứng dụng (22/12/2026). Ctrl + 1…6 lên thẳng cảnh · 7 micro · 8 phần tiếp · 9 đoạn hay · 0 che gấp · Ctrl + Alt + D hiện lời mời (Ctrl + Alt + số / M N K vẫn ăn).
// Dùng RegisterEventHotKey nên không cần xin quyền Trợ năng. Nói thẳng với OBS: trang Bàn live bị che, bị ngủ thì phím vẫn ăn.
// tools/live.py (_phim_bat) dịch và chạy. OBS tắt 12 giây thì tự thoát. Thử: live_phim --bam 3,m,k
import AppKit
import Carbon
import CryptoKit

let GOC = "http://127.0.0.1:8765/api/"
let CANH = ["1": "Chờ", "2": "Mặt", "3": "Màn hình + mặt", "4": "Màn hình", "5": "Nghỉ", "6": "Kết"]   // cùng thứ tự với SCENES trong obs.js
let CO_MIC: Set<String> = ["Mặt", "Màn hình + mặt", "Màn hình"], CO_MAN: Set<String> = ["Màn hình + mặt", "Màn hình"]
let PHIM: [(String, Int)] = [("1", kVK_ANSI_1), ("2", kVK_ANSI_2), ("3", kVK_ANSI_3), ("4", kVK_ANSI_4), ("5", kVK_ANSI_5), ("6", kVK_ANSI_6), ("0", kVK_ANSI_0), ("m", kVK_ANSI_M), ("n", kVK_ANSI_N), ("k", kVK_ANSI_K), ("d", kVK_ANSI_D)]
struct Loi: Error { let chu: String }
typealias J = [String: Any]

func api(_ a: String, _ b: J? = nil) async throws -> J {
    var r = URLRequest(url: URL(string: GOC + a)!, timeoutInterval: 6)
    if let b { r.httpMethod = "POST"; r.httpBody = try JSONSerialization.data(withJSONObject: b) }
    let (d, _) = try await URLSession.shared.data(for: r)
    let j = (try JSONSerialization.jsonObject(with: d) as? J) ?? [:]
    if let e = j["error"] as? String { throw Loi(chu: e) }
    return j
}

// ---------- OBS ----------
actor Obs {
    var ws: URLSessionWebSocketTask?, n = 0
    func doc(_ w: URLSessionWebSocketTask) async throws -> J {
        switch try await w.receive() {
        case .string(let s): return (try JSONSerialization.jsonObject(with: Data(s.utf8)) as? J) ?? [:]
        case .data(let d): return (try JSONSerialization.jsonObject(with: d) as? J) ?? [:]
        @unknown default: return [:]
        }
    }
    func gui(_ w: URLSessionWebSocketTask, _ j: J) async throws { try await w.send(.string(String(data: try JSONSerialization.data(withJSONObject: j), encoding: .utf8)!)) }
    // Mỗi lần bấm mở 1 kết nối mới (trên máy, vài mili giây): khỏi lo kết nối cũ chết ngầm
    func phien() async throws -> URLSessionWebSocketTask {
        let port = (try await api("live_status"))["ws_port"] as? Int ?? 4455
        let w = URLSession.shared.webSocketTask(with: URL(string: "ws://127.0.0.1:\(port)")!); w.resume()
        let hello = try await doc(w); var d: J = ["rpcVersion": 1, "eventSubscriptions": 0]
        if let a = (hello["d"] as? J)?["authentication"] as? J { d["authentication"] = (try await api("live_auth", a))["auth"] }
        try await gui(w, ["op": 1, "d": d]); _ = try await doc(w)
        return w
    }
    func goi(_ t: String, _ d: J = [:]) async throws -> J {
        if ws == nil { ws = try await phien() }
        let w = ws!; n += 1; let id = String(n)
        try await gui(w, ["op": 6, "d": ["requestType": t, "requestId": id, "requestData": d]])
        while true { let m = try await doc(w); guard m["op"] as? Int == 7, let r = m["d"] as? J, r["requestId"] as? String == id else { continue }
            guard (r["requestStatus"] as? J)?["result"] as? Bool == true else { throw Loi(chu: (r["requestStatus"] as? J)?["comment"] as? String ?? "OBS từ chối") }
            return r["responseData"] as? J ?? [:] }
    }
    func xong() { ws?.cancel(with: .normalClosure, reason: nil); ws = nil }
}
let obs = Obs()

func lenCanh(_ ten: String, cat: Bool = false) async throws {
    guard cat else { _ = try await obs.goi("SetCurrentProgramScene", ["sceneName": ten]); return }
    let l = try await obs.goi("GetSceneTransitionList"), cu = l["currentSceneTransitionName"] as? String
    let c = (l["transitions"] as? [J])?.first { $0["transitionKind"] as? String == "cut_transition" }?["transitionName"] as? String
    if let c { _ = try await obs.goi("SetCurrentSceneTransition", ["transitionName": c]) }
    _ = try await obs.goi("SetCurrentProgramScene", ["sceneName": ten])
    try await Task.sleep(nanoseconds: 150_000_000)
    if c != nil, let cu { _ = try? await obs.goi("SetCurrentSceneTransition", ["transitionName": cu]) }
}

/// Làm 1 phím, trả câu báo và có phải chuyện cần để ý không
func lam(_ k: String) async throws -> (String, Bool) {
    if let ten = CANH[k] {
        try await lenCanh(ten); _ = try? await obs.goi("BroadcastCustomEvent", ["eventData": ["phim": k]])
        let im = (try await obs.goi("GetInputMute", ["inputName": "Micro"]))["inputMuted"] as? Bool == true, tat = CO_MIC.contains(ten) && im
        return tat ? (ten + " · micro đang TẮT", true) : (ten, false)
    }
    switch k {
    case "0":
        _ = try await obs.goi("SetInputMute", ["inputName": "Micro", "inputMuted": true]); try await lenCanh("Nghỉ", cat: true)
        _ = try? await obs.goi("BroadcastCustomEvent", ["eventData": ["phim": k]])
        return ("Đã che · micro TẮT", true)
    case "m":
        let tat = (try await obs.goi("ToggleInputMute", ["inputName": "Micro"]))["inputMuted"] as? Bool == true
        return tat ? ("Micro TẮT", true) : ("Micro bật", false)
    case "n":
        let s = (try await api("live_status"))["show"] as? J ?? [:], b = s["beats"] as? [J] ?? [], i = (s["i"] as? Int ?? -1) + 1
        guard i < b.count else { return ("Đã ở phần cuối", true) }
        _ = try await api("live_step", ["i": i]); return ("\(i + 1)/\(b.count) · \(b[i]["t"] as? String ?? "")", false)
    case "k": _ = try await api("live_mark", [:]); return ("Đã đánh dấu đoạn hay", false)
    case "d": _ = try await api("live_over", ["moi": ["ngay": 1]]); return ("Đang hiện lời mời", false)
    default: return ("", false)
    }
}

// ---------- báo nhỏ trên màn hình của anh ----------
@MainActor final class Bao {
    var p: NSPanel?, hen: Timer?
    nonisolated init() {}
    func hien(_ chu: String, _ do_: Bool, tranh: String, dangChieu: Bool) {
        // Không hiện trên màn hình đang chiếu cho người xem. Chỉ có 1 màn thì chỉ hiện khi cảnh đang phát không có màn hình.
        let ma = { (s: NSScreen) -> String in
            guard let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID, let u = CGDisplayCreateUUIDFromDisplayID(n)?.takeRetainedValue() else { return "" }
            return CFUUIDCreateString(nil, u) as String }
        guard let man = NSScreen.screens.first(where: { ma($0).caseInsensitiveCompare(tranh) != .orderedSame }) ?? (dangChieu ? nil : NSScreen.main) else { return }
        p?.orderOut(nil); hen?.invalidate()
        let t = NSTextField(labelWithString: chu); t.font = .systemFont(ofSize: 22, weight: .bold); t.textColor = do_ ? .white : NSColor(red: 0.078, green: 0.067, blue: 0.169, alpha: 1)
        t.lineBreakMode = .byTruncatingTail; t.sizeToFit(); let w = min(t.frame.width, 560) + 44, h: CGFloat = 54
        t.frame = NSRect(x: 22, y: (h - t.frame.height) / 2, width: w - 44, height: t.frame.height)
        let q = NSPanel(contentRect: NSRect(x: man.visibleFrame.midX - w / 2, y: man.visibleFrame.maxY - h - 26, width: w, height: h), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        q.level = .statusBar; q.isOpaque = false; q.backgroundColor = .clear; q.ignoresMouseEvents = true; q.hasShadow = true; q.sharingType = .none; q.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        let v = NSView(frame: NSRect(x: 0, y: 0, width: w, height: h)); v.wantsLayer = true; v.layer?.cornerRadius = 15
        v.layer?.backgroundColor = (do_ ? NSColor(red: 0.86, green: 0.2, blue: 0.24, alpha: 1) : NSColor(red: 0.831, green: 1, blue: 0.31, alpha: 1)).cgColor
        v.addSubview(t); q.contentView = v; q.orderFrontRegardless(); p = q
        hen = Timer.scheduledTimer(withTimeInterval: do_ ? 2.4 : 1.4, repeats: false) { _ in MainActor.assumeIsolated { q.orderOut(nil) } }
    }
}
@MainActor let bao = Bao()

var truoc: Task<Void, Never>?
/// Bấm nhanh nhiều phím thì làm lần lượt, không chen nhau
func bam(_ k: String) {
    let cu = truoc
    truoc = Task {
        await cu?.value
        var kq: (String, Bool)
        do { kq = try await lam(k) } catch let e as Loi { kq = (e.chu, true) } catch { kq = ("Chưa nối được bàn live", true) }
        let man = ((try? await obs.goi("GetInputSettings", ["inputName": "Màn hình live"]))?["inputSettings"] as? J)?["display_uuid"] as? String ?? ""
        let canh = (try? await obs.goi("GetCurrentProgramScene"))?["currentProgramSceneName"] as? String ?? ""
        await obs.xong()
        print(k, kq.0); fflush(stdout)
        await bao.hien(kq.0, kq.1, tranh: man, dangChieu: CO_MAN.contains(canh))
    }
}

let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let thu = CommandLine.arguments.firstIndex(of: "--bam").map { CommandLine.arguments[$0 + 1].split(separator: ",").map(String.init) }
if let thu { for k in thu { bam(k) }; let t = truoc; Task { await t?.value; try? await Task.sleep(nanoseconds: 900_000_000); exit(0) } }
else {
    var loai = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    InstallEventHandler(GetApplicationEventTarget(), { _, e, _ in
        var id = EventHotKeyID(); GetEventParameter(e, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
        if Int(id.id) < PHIM.count { bam(PHIM[Int(id.id)].0) }
        return noErr }, 1, &loai, nil, nil)
    var hong: [String] = []
    func dangKy(_ phim: Int, _ giu: Int, _ i: Int, _ ten: String) { var r: EventHotKeyRef?
        if RegisterEventHotKey(UInt32(phim), UInt32(giu), EventHotKeyID(signature: 0x4753_4C56, id: UInt32(i)), GetApplicationEventTarget(), 0, &r) != noErr { hong.append(ten) } }
    // Chỉ SỐ mới dùng Ctrl trần: Ctrl + chữ là phím sẵn có của Terminal và ô gõ chữ (Ctrl + D thoát phiên, Ctrl + K xoá dòng)
    let hang = [kVK_ANSI_0, kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9]
    let ben = [kVK_ANSI_Keypad0, kVK_ANSI_Keypad1, kVK_ANSI_Keypad2, kVK_ANSI_Keypad3, kVK_ANSI_Keypad4, kVK_ANSI_Keypad5, kVK_ANSI_Keypad6, kVK_ANSI_Keypad7, kVK_ANSI_Keypad8, kVK_ANSI_Keypad9]
    for (n, k) in ["0", "1", "2", "3", "4", "5", "6", "m", "n", "k"].enumerated() {   // 7 micro, 8 phần tiếp, 9 đoạn hay
        let i = PHIM.firstIndex { $0.0 == k }!
        for giu in [controlKey, controlKey | optionKey] { dangKy(hang[n], giu, i, "\(giu)+\(n)"); dangKy(ben[n], giu, i, "\(giu)+so \(n)") } }
    for (i, p) in PHIM.enumerated() where p.0.first!.isLetter { dangKy(p.1, controlKey | optionKey, i, p.0) }
    print("san sang, hong:", hong); fflush(stdout)
    var vang = 0, thay = false
    Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { _ in
        let mat = NSRunningApplication.runningApplications(withBundleIdentifier: "com.obsproject.obs-studio").isEmpty
        if !mat { thay = true }; vang = mat ? vang + 1 : 0
        if vang >= (thay ? 4 : 30) { exit(0) } }   // lúc mới mở bàn thì chờ OBS lên tới 90 giây
}
app.run()
