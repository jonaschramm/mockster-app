// Mockster fuer das iPad: die Web-App im Vollbild, quer, Bildschirm bleibt an.
import AVFoundation
import SwiftUI
import WebKit

@main
struct MocksterApp: App {
    init() {
        // Musik spielt auch, wenn das iPad stumm geschaltet ist.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
    }

    var body: some Scene {
        WindowGroup {
            GameView()
                .statusBarHidden(true)
                .persistentSystemOverlays(.hidden)
                .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        }
    }
}

struct GameView: View {
    @State private var failed = false
    @State private var reloads = 0

    var body: some View {
        ZStack {
            Color("Grund").ignoresSafeArea()
            WebView(failed: $failed, reloads: reloads).ignoresSafeArea()
            if failed {
                VStack(spacing: 14) {
                    Text("Keine Verbindung").font(.title2.weight(.medium))
                    Text("Mockster braucht Internet für die Musik.").foregroundStyle(.secondary)
                    Button("Erneut versuchen") {
                        failed = false
                        reloads += 1
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(red: 0x1E / 255, green: 0x6B / 255, blue: 0x4F / 255))
                    .padding(.top, 6)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color("Grund"))
            }
        }
    }
}

struct WebView: UIViewRepresentable {
    @Binding var failed: Bool
    let reloads: Int

    private static let url: URL = {
        let value = Bundle.main.object(forInfoDictionaryKey: "MocksterURL") as? String ?? ""
        return URL(string: value) ?? URL(string: "https://jonaschramm.github.io/mockster-app/")!
    }()

    func makeCoordinator() -> Coordinator { Coordinator(failed: $failed) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Die Web-App erkennt daran die iPad-App (Tischmodus an, kein Service Worker).
        config.userContentController.addUserScript(
            WKUserScript(source: "window.mocksterNative = 'ipad';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        // Nichts soll scrollen, federn oder zoomen: die Seite ist fest, nur Inhalte darin bewegen sich.
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.pinchGestureRecognizer?.isEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.allowsBackForwardNavigationGestures = false
        web.load(URLRequest(url: Self.url, cachePolicy: .reloadIgnoringLocalCacheData))
        context.coordinator.reloads = reloads
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        guard context.coordinator.reloads != reloads else { return }
        context.coordinator.reloads = reloads
        web.load(URLRequest(url: Self.url, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var failed: Binding<Bool>
        var reloads = 0
        init(failed: Binding<Bool>) { self.failed = failed }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            failed.wrappedValue = true
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            failed.wrappedValue = false
            // Nur lesen: welche Version ist geladen? Start mit -info, gibt MOCKSTER_INFO aus und beendet sich.
            if ProcessInfo.processInfo.arguments.contains("-info") && !selftestRan {
                selftestRan = true
                let js = "return JSON.stringify({ script: document.querySelector('script[type=module]')?.src || null, view: document.getElementById('app')?.className, profile: !!document.querySelector('[data-action=profiles], .avatar'), profiles: (JSON.parse(localStorage.getItem('mockster.profiles') || '[]')).length })"
                webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
                    if case .success(let v) = result { print("MOCKSTER_INFO \(v)") } else { print("MOCKSTER_INFO_FEHLER") }
                    fflush(stdout)
                    exit(0)
                }
                return
            }
            if ProcessInfo.processInfo.arguments.contains("-selftest") && !selftestRan {
                selftestRan = true
                runSelftest(webView)
            }
        }

        // Tontest: neues Spiel, Song abspielen, nach 6 Sekunden Spielzeit melden, App beenden.
        // Start: xcrun simctl launch --console-pty <Simulator> de.jonaschramm.mockster -selftest
        private var selftestRan = false
        private func runSelftest(_ webView: WKWebView) {
            let script = """
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const tap = (sel) => document.querySelector(sel)?.click();
            // Eigene Einstellungen merken und am Ende wiederherstellen.
            const saved = localStorage.getItem('mockster.setup');
            const savedGame = localStorage.getItem('mockster.game');
            tap('[data-action="home"]'); await wait(300);
            tap('[data-action="new"]'); await wait(600);
            const before = { sound: JSON.parse(saved || '{}').sound || 'preview', startDisabled: !!document.querySelector('[data-action="start"]')?.disabled };
            tap('[data-action="sound"][data-v="preview"]'); await wait(300);
            tap('[data-action="start"]'); await wait(1000);
            tap('[data-action="play"]'); await wait(6000);
            const d = window.mocksterDebug ? window.mocksterDebug() : null;
            tap('[data-action="play"]'); await wait(300);
            if (saved === null) localStorage.removeItem('mockster.setup'); else localStorage.setItem('mockster.setup', saved);
            if (savedGame === null) localStorage.removeItem('mockster.game'); else localStorage.setItem('mockster.game', savedGame);
            return JSON.stringify({ ...d, before });
            """
            webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success(let value): print("MOCKSTER_SELFTEST \(value)")
                case .failure(let error): print("MOCKSTER_SELFTEST_FEHLER \(error)")
                }
                fflush(stdout)
                exit(0)
            }
        }
    }
}
