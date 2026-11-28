import Foundation
import Network

/// 只监听 127.0.0.1 的极简 HTTP/1.1 静态文件服务。
/// 存在的唯一理由：让 WKWebView 拿到 http://127.0.0.1 这个安全源，
/// 从而使 IndexedDB、WebCrypto（导出加密）正常工作。
final class LoopbackServer {
    private let root: URL
    private let queue = DispatchQueue(label: "fusheng.loopback")
    private var listener: NWListener?
    private(set) var port: UInt16 = 0

    init(root: URL) {
        self.root = root
    }

    func start() throws {
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: .any)

        let l = try NWListener(using: params)
        let ready = DispatchSemaphore(value: 0)
        l.stateUpdateHandler = { state in
            if case .ready = state { ready.signal() }
        }
        l.newConnectionHandler = { [weak self] conn in
            self?.handle(conn)
        }
        l.start(queue: queue)
        _ = ready.wait(timeout: .now() + 5)

        guard let p = l.port?.rawValue else {
            throw NSError(domain: "fusheng.loopback", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "listener not ready"])
        }
        port = p
        listener = l
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func handle(_ conn: NWConnection) {
        conn.start(queue: queue)
        readHead(conn, buffer: Data())
    }

    private func readHead(_ conn: NWConnection, buffer: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 16 * 1024) { [weak self] data, _, isComplete, error in
            guard let self = self else { return }
            var buf = buffer
            if let d = data { buf.append(d) }

            if let range = buf.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: buf[..<range.lowerBound], as: UTF8.self)
                self.respond(conn, head: head)
                return
            }
            if isComplete || error != nil || buf.count > 64 * 1024 {
                conn.cancel()
                return
            }
            self.readHead(conn, buffer: buf)
        }
    }

    private func respond(_ conn: NWConnection, head: String) {
        let firstLine = head.split(separator: "\r\n").first.map(String.init) ?? ""
        let parts = firstLine.split(separator: " ")
        guard parts.count >= 2 else {
            return send(conn, status: "400 Bad Request", mime: "text/plain", body: Data())
        }

        var path = String(parts[1])
        if let q = path.firstIndex(of: "?") { path = String(path[..<q]) }
        path = path.removingPercentEncoding ?? path
        if path == "/" { path = "/index.html" }
        if path.contains("..") {
            return send(conn, status: "403 Forbidden", mime: "text/plain", body: Data())
        }

        let file = root.appendingPathComponent(String(path.dropFirst()))
        guard let data = try? Data(contentsOf: file) else {
            return send(conn, status: "404 Not Found", mime: "text/plain", body: Data("not found".utf8))
        }
        send(conn, status: "200 OK", mime: LoopbackServer.mime(of: path), body: data)
    }

    private func send(_ conn: NWConnection, status: String, mime: String, body: Data) {
        var head = "HTTP/1.1 \(status)\r\n"
        head += "Content-Type: \(mime)\r\n"
        head += "Content-Length: \(body.count)\r\n"
        head += "Cache-Control: no-store\r\n"
        head += "Connection: close\r\n\r\n"

        var out = Data(head.utf8)
        out.append(body)

        conn.send(content: out, completion: .contentProcessed { _ in
            conn.cancel()
        })
    }

    private static func mime(of path: String) -> String {
        let p = path.lowercased()
        if p.hasSuffix(".html") || p.hasSuffix(".htm") { return "text/html; charset=utf-8" }
        if p.hasSuffix(".css") { return "text/css; charset=utf-8" }
        if p.hasSuffix(".js") || p.hasSuffix(".mjs") { return "application/javascript; charset=utf-8" }
        if p.hasSuffix(".json") { return "application/json; charset=utf-8" }
        if p.hasSuffix(".svg") { return "image/svg+xml" }
        if p.hasSuffix(".png") { return "image/png" }
        if p.hasSuffix(".jpg") || p.hasSuffix(".jpeg") { return "image/jpeg" }
        if p.hasSuffix(".webp") { return "image/webp" }
        if p.hasSuffix(".woff2") { return "font/woff2" }
        return "application/octet-stream"
    }
}
