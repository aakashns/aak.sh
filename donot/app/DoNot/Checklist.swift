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
    enum Outcome: String, Codable {
        case didIt, avoided
    }

    struct Reflection: Codable, Equatable {
        var feeling = ""
        var reason = ""
    }

    struct Item: Identifiable, Codable, Equatable {
        let id: UUID
        let action: String
        let start: Day
        var end: Day?
        var reflection: Reflection
        var outcomes: [Day: Outcome] = [:]

        func active(on day: Day) -> Bool {
            start <= day && (end.map { day < $0 } ?? true)
        }
    }

    private(set) var items: [Item] = []

    func items(on day: Day) -> [Item] {
        items.filter { $0.active(on: day) }
    }

    func history(before today: Day) -> [Day] {
        guard let first = items.map(\.start).min() else { return [] }
        return stride(from: today.number - 1, through: first.number, by: -1).map(Day.init(number:))
    }

    static func action(from text: String) -> String {
        var action = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if action.lowercased().hasPrefix("do not ") {
            action = String(action.dropFirst(7)).trimmingCharacters(in: .whitespaces)
        }
        return action.lowercased() == "do not" ? "" : action
    }

    mutating func add(_ text: String, on day: Day, reflection: Reflection = Reflection()) {
        let action = Self.action(from: text)
        guard !action.isEmpty else { return }
        items.append(Item(id: UUID(), action: action, start: day, reflection: reflection))
    }

    mutating func reflect(_ reflection: Reflection, on id: UUID) {
        guard let i = items.firstIndex(where: { $0.id == id }) else { return }
        items[i].reflection = reflection
    }

    mutating func toggle(_ outcome: Outcome, for id: UUID, on day: Day) {
        guard let i = items.firstIndex(where: { $0.id == id && $0.active(on: day) }) else { return }
        items[i].outcomes[day] = items[i].outcomes[day] == outcome ? nil : outcome
    }

    mutating func remove(_ id: UUID, on day: Day) {
        guard let i = items.firstIndex(where: { $0.id == id && $0.active(on: day) }) else { return }
        if items[i].start == day {
            items.remove(at: i)
        } else {
            items[i].end = day
            items[i].outcomes = items[i].outcomes.filter { $0.key < day }
        }
    }
}

// In 0.1.0 a check meant "avoided". Unchecked dates had no recorded outcome.
extension Checklist.Item {
    private enum LegacyKeys: CodingKey { case checks }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        id = try fields.decode(UUID.self, forKey: .id)
        action = try fields.decode(String.self, forKey: .action)
        start = try fields.decode(Day.self, forKey: .start)
        end = try fields.decodeIfPresent(Day.self, forKey: .end)
        reflection = try fields.decodeIfPresent(Checklist.Reflection.self, forKey: .reflection) ?? .init()
        if fields.contains(.outcomes) {
            outcomes = try fields.decode([Day: Checklist.Outcome].self, forKey: .outcomes)
        } else {
            let legacy = try decoder.container(keyedBy: LegacyKeys.self)
            for day in try legacy.decode(Set<Day>.self, forKey: .checks) {
                outcomes[day] = .avoided
            }
        }
    }
}
