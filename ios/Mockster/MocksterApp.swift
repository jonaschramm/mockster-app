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
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.allowsBackForwardNavigationGestures = false
        web.load(URLRequest(url: Self.url))
        context.coordinator.reloads = reloads
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        guard context.coordinator.reloads != reloads else { return }
        context.coordinator.reloads = reloads
        web.load(URLRequest(url: Self.url))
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
        }
    }
}
