import LocalAuthentication
import SwiftUI

extension Color {
    static let lime = Color(red: 196/255, green: 247/255, blue: 128/255)
    static let surface = Color(white: 0.105)
}

@main
struct DoNotApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
                .tint(.lime)
                .preferredColorScheme(.dark)
        }
    }
}

@MainActor @Observable
final class Session {
    private var pending: Task<(Vault, Checklist), Error>?
    private var vault: Vault?
    private(set) var list = Checklist()
    private(set) var message: String?
    var saveFailed = false
    var isUnlocked: Bool { vault != nil }
    var isUnlocking: Bool { pending != nil }

    func unlock() async {
        guard !isUnlocking, !isUnlocked else { return }
        message = nil
        let request = Task { try await Vault.open() }
        pending = request
        defer { if pending == request { pending = nil } }
        do {
            let (storage, contents) = try await request.value
            guard pending == request else { return }
            vault = storage
            list = contents
        } catch {
            guard pending == request else { return }
            switch error {
            case LAError.userCancel, LAError.systemCancel, LAError.appCancel:
                break
            case LAError.passcodeNotSet:
                message = "Set an iPhone passcode in Settings to use Do Not."
            case Vault.Failure.keyMissing:
                message = "The original encryption key is missing. Your saved list can’t be recovered."
            default:
                message = "Couldn’t unlock your list. Your saved data hasn’t been changed."
            }
        }
    }

    func lock() {
        pending?.cancel()
        pending = nil
        vault = nil
        list = Checklist()
        saveFailed = false
        message = nil
    }

    @discardableResult
    func update(_ change: (inout Checklist) -> Void) -> Bool {
        guard let vault else { return false }
        var next = list
        change(&next)
        do {
            try vault.save(next)
            list = next
            return true
        } catch {
            saveFailed = true
            return false
        }
    }
}

struct RootView: View {
    @Environment(\.scenePhase) private var phase
    @State private var session = Session()

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if session.isUnlocked {
                TrackerView(session: session)
                    .privacySensitive()
                    .opacity(phase == .active ? 1 : 0)
                    .accessibilityHidden(phase != .active)
            } else {
                VStack(spacing: 18) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 38))
                        .foregroundStyle(Color.lime)
                        .frame(width: 88, height: 88)
                        .background(Color.lime.opacity(0.1), in: Circle())
                    Text("Do Not")
                        .font(.largeTitle.bold())
                    Text(session.message ?? "Your list and history are encrypted on this iPhone.")
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 290)
                    Button {
                        Task { await session.unlock() }
                    } label: {
                        Label("Unlock", systemImage: "faceid")
                            .font(.headline)
                            .padding(.horizontal, 32)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    .foregroundStyle(.black)
                    .buttonBorderShape(.capsule)
                    .disabled(session.isUnlocking)
                    .padding(.top, 12)
                }
                .padding()
            }
        }
        .onChange(of: phase) { _, phase in
            if phase == .background { session.lock() }
        }
    }
}
