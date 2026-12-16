import Foundation

// Count local calendar days, so a check keeps its date across time zones and DST.
struct Day: Codable, Hashable, Comparable {
    let number: Int

    init(_ date: Date = .now, timeZone: TimeZone = .current) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let components = calendar.dateComponents([.year, .month, .day], from: date)
        number = Self.utc.dateComponents([.day], from: .init(timeIntervalSinceReferenceDate: 0),
                                         to: Self.utc.date(from: components)!).day!
    }

    init(number: Int) {
        self.number = number
    }

    private static let utc: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }()

    var date: Date {
        let utcDate = Self.utc.date(byAdding: .day, value: number, to: Date(timeIntervalSinceReferenceDate: 0))!
        let parts = Self.utc.dateComponents([.year, .month, .day], from: utcDate)
        return Calendar(identifier: .gregorian).date(from: parts)!
    }

    static func < (lhs: Day, rhs: Day) -> Bool { lhs.number < rhs.number }
}

struct Checklist: Codable, Equatable {
    struct Item: Identifiable, Codable, Equatable {
        let id: UUID
        let action: String
        let start: Day
        var end: Day?
        var checks: Set<Day> = []

        func active(on day: Day) -> Bool {
            start <= day && (end.map { day < $0 } ?? true)
        }
    }

    private(set) var items: [Item] = []

    func items(on day: Day) -> [Item] {
        items.filter { $0.active(on: day) }
    }

    func history(through today: Day) -> [Day] {
        guard let first = items.map(\.start).min() else { return [] }
        return stride(from: today.number, through: first.number, by: -1).map(Day.init(number:))
    }

    static func action(from text: String) -> String {
        var action = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if action.lowercased().hasPrefix("do not ") {
            action = String(action.dropFirst(7)).trimmingCharacters(in: .whitespaces)
        }
        return action.lowercased() == "do not" ? "" : action
    }

    mutating func add(_ text: String, on day: Day) {
        let action = Self.action(from: text)
        guard !action.isEmpty else { return }
        items.append(Item(id: UUID(), action: action, start: day))
    }

    mutating func toggle(_ id: UUID, on day: Day) {
        guard let i = items.firstIndex(where: { $0.id == id && $0.active(on: day) }) else { return }
        if items[i].checks.remove(day) == nil {
            items[i].checks.insert(day)
        }
    }

    mutating func remove(_ id: UUID, on day: Day) {
        guard let i = items.firstIndex(where: { $0.id == id && $0.active(on: day) }) else { return }
        if items[i].start == day {
            items.remove(at: i)
        } else {
            items[i].end = day
            items[i].checks = items[i].checks.filter { $0 < day }
        }
    }
}
