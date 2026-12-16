import CryptoKit
import XCTest
@testable import DoNot

final class DoNotTests: XCTestCase {
    let first = Day(number: 40)
    let second = Day(number: 41)
    let third = Day(number: 42)

    func testDailyChecksAndHistory() throws {
        var list = Checklist()
        list.add("   ", on: first)
        list.add("Do not", on: first)
        XCTAssertTrue(list.items.isEmpty)
        list.add(" Do not watch YouTube ", on: first)
        let item = try XCTUnwrap(list.items.first)
        XCTAssertEqual(item.action, "watch YouTube")
        list.toggle(.avoided, for: item.id, on: first)
        list.add("skip lunch", on: third)
        XCTAssertEqual(list.history(before: third), [second, first])
        XCTAssertEqual(list.items(on: first).count, 1)
        XCTAssertEqual(list.items(on: second).count, 1)
        XCTAssertEqual(list.items(on: third).count, 2)
        XCTAssertNil(list.items[0].outcomes[third])
        list.toggle(.avoided, for: item.id, on: third)
        list.toggle(.avoided, for: item.id, on: first)
        XCTAssertEqual(list.items[0].outcomes, [third: .avoided])
    }

    func testHistoryOnlyIncludesEarlierDays() {
        var list = Checklist()
        XCTAssertTrue(list.history(before: first).isEmpty)
        list.add("hit snooze", on: first)
        XCTAssertTrue(list.history(before: first).isEmpty)
        XCTAssertEqual(list.history(before: second), [first])
        list.remove(list.items[0].id, on: second)
        XCTAssertEqual(list.history(before: third), [second, first])
        XCTAssertTrue(list.items(on: second).isEmpty)
    }

    func testLegacyChecksBecomeAvoidedAndOtherDaysStayUnmarked() throws {
        let legacy = """
        {"items":[{"id":"D85F47AE-5E97-4EDE-8ED7-018E13844D64","action":"skip lunch",
                   "start":{"number":40},"checks":[{"number":41}]}]}
        """
        var list = try JSONDecoder().decode(Checklist.self, from: Data(legacy.utf8))
        let item = try XCTUnwrap(list.items.first)
        XCTAssertEqual(item.outcomes, [second: .avoided])
        XCTAssertEqual(item.reflection, .init())
        list.toggle(.didIt, for: item.id, on: second)
        XCTAssertEqual(list.items[0].outcomes, [second: .didIt])
        list.toggle(.didIt, for: item.id, on: second)
        XCTAssertTrue(list.items[0].outcomes.isEmpty)
        XCTAssertEqual(try JSONDecoder().decode(Checklist.self, from: JSONEncoder().encode(list)), list)
    }

    func testReflectionsBelongToTheItemAcrossDates() throws {
        var list = Checklist()
        let original = Checklist.Reflection(feeling: "Tired", reason: "Sleep better")
        list.add("stay up late", on: first, reflection: original)
        let item = try XCTUnwrap(list.items.first)
        XCTAssertEqual(item.reflection, original)
        list.toggle(.avoided, for: item.id, on: first)
        let updated = Checklist.Reflection(feeling: "Exhausted", reason: "Wake up rested")
        list.reflect(updated, on: item.id)
        XCTAssertEqual(list.items(on: second).first?.reflection, updated)
        XCTAssertEqual(list.items(on: first).first?.outcomes, [first: .avoided])
    }

    func testRemovalPreservesPastChecks() throws {
        var list = Checklist()
        list.add("skip lunch", on: first)
        let item = try XCTUnwrap(list.items.first)
        list.toggle(.avoided, for: item.id, on: first)
        list.remove(item.id, on: second)
        XCTAssertEqual(list.items(on: first).first?.outcomes, [first: .avoided])
        XCTAssertTrue(list.items(on: second).isEmpty)
        XCTAssertTrue(list.items(on: third).isEmpty)
        list.add("typo", on: third)
        list.remove(try XCTUnwrap(list.items.last).id, on: third)
        XCTAssertEqual(list.items.count, 1)
    }

    func testCalendarDaysAcrossDSTAndTimeZones() throws {
        let ny = try XCTUnwrap(TimeZone(identifier: "America/New_York"))
        let formatter = ISO8601DateFormatter()
        let start = try XCTUnwrap(formatter.date(from: "2026-03-08T05:00:00Z"))
        let next = try XCTUnwrap(formatter.date(from: "2026-03-09T04:00:00Z"))
        XCTAssertEqual(Day(start, timeZone: ny).number + 1, Day(next, timeZone: ny).number)
        XCTAssertEqual(Day(next, timeZone: ny), Day(next, timeZone: .gmt))
        let before = next.addingTimeInterval(-1)
        XCTAssertNotEqual(Day(before, timeZone: ny), Day(before, timeZone: .gmt))
        XCTAssertEqual(Day(Day().date), Day())
    }

    func testEncryptedRoundTripAndTampering() throws {
        let file = URL.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: file) }
        let vault = Vault(file: file, key: SymmetricKey(size: .bits256))
        var list = Checklist()
        list.add("private sample", on: first)
        list.toggle(.didIt, for: list.items[0].id, on: second)
        list.reflect(.init(feeling: "private feeling", reason: "private reason"), on: list.items[0].id)
        try vault.save(list)
        let firstWrite = try Data(contentsOf: file)
        XCTAssertNil(firstWrite.range(of: Data("private sample".utf8)))
        XCTAssertNil(firstWrite.range(of: Data("private feeling".utf8)))
        XCTAssertNil(firstWrite.range(of: Data("private reason".utf8)))
        XCTAssertEqual(try vault.decode(firstWrite), list)
        try vault.save(list)
        var bytes = try Data(contentsOf: file)
        XCTAssertNotEqual(firstWrite, bytes)
        let wrongKey = Vault(file: file, key: SymmetricKey(size: .bits256))
        XCTAssertThrowsError(try wrongKey.decode(bytes))
        bytes[bytes.count / 2] ^= 1
        XCTAssertThrowsError(try vault.decode(bytes))
        XCTAssertThrowsError(try vault.decode(Data()))
    }
}
