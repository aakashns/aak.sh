import CryptoKit
import Foundation
import LocalAuthentication
import Security

struct Vault {
    enum Failure: Error {
        case keyMissing, keyUnavailable, corrupt
    }

    let file: URL
    let key: SymmetricKey

    static func open() async throws -> (Vault, Checklist) {
        // Authenticate even on first launch, before a key exists.
        let context = LAContext()
        defer { context.invalidate() }
        guard try await context.evaluatePolicy(.deviceOwnerAuthentication,
            localizedReason: "Unlock your Do Not list and history.") else { throw Failure.keyUnavailable }
        try Task.checkCancellation()

        var directory = URL.applicationSupportDirectory.appending(path: "Private", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try directory.setResourceValues(values)
        let file = directory.appending(path: "checklist.sealed")

        let data: Data?
        do {
            data = try Data(contentsOf: file)
        } catch CocoaError.fileReadNoSuchFile {
            data = nil
        }
        let key = try loadKey(using: context, allowCreation: data == nil)
        let vault = Vault(file: file, key: key)
        return (vault, try data.map(vault.decode) ?? Checklist())
    }

    private static func loadKey(using context: LAContext, allowCreation: Bool) throws -> SymmetricKey {
        var query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "sh.aak.donot",
            kSecAttrAccount: "checklist-key-v1",
            kSecUseAuthenticationContext: context
        ]
        var result: CFTypeRef?
        query[kSecReturnData] = true
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecSuccess, let bytes = result as? Data, bytes.count == 32 {
            return SymmetricKey(data: bytes)
        }
        guard status == errSecItemNotFound else { throw Failure.keyUnavailable }
        guard allowCreation else { throw Failure.keyMissing }

        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil
        ) else { throw Failure.keyUnavailable }
        let key = SymmetricKey(size: .bits256)
        query[kSecReturnData] = nil
        query[kSecAttrAccessControl] = access
        query[kSecValueData] = key.withUnsafeBytes { Data($0) }
        guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else {
            throw Failure.keyUnavailable
        }
        return key
    }

    func decode(_ data: Data) throws -> Checklist {
        let box = try AES.GCM.SealedBox(combined: data)
        return try JSONDecoder().decode(Checklist.self, from: AES.GCM.open(box, using: key))
    }

    func save(_ checklist: Checklist) throws {
        let bytes = try JSONEncoder().encode(checklist)
        guard let data = try AES.GCM.seal(bytes, using: key).combined else { throw Failure.corrupt }
        try data.write(to: file, options: [.atomic, .completeFileProtection])
    }
}
