import SwiftUI

struct TrackerView: View {
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiateWithoutColor
    @Bindable var session: Session
    @State private var today = Day()
    @State private var draft: ItemDraft?
    @State private var removal: Checklist.Item?

    var body: some View {
        ZStack {
            TabView {
                todayView.tabItem { Label("Today", systemImage: "list.bullet") }
                historyView.tabItem { Label("History", systemImage: "calendar") }
            }
            .opacity(draft == nil ? 1 : 0)
            .accessibilityHidden(draft != nil)

            if let draft {
                NavigationStack {
                    ItemEditor(draft: draft, cancel: { self.draft = nil }, save: saveDraft)
                }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in
            today = Day()
        }
        .alert("Couldn’t save this change", isPresented: $session.saveFailed) {
            Button("OK") {}
        } message: {
            Text("Check your available storage and try again.")
        }
        .confirmationDialog("Remove from today and future days?", isPresented: Binding(
            get: { removal != nil }, set: { if !$0 { removal = nil } }
        ), titleVisibility: .visible, presenting: removal) { item in
            Button("Remove item", role: .destructive) {
                session.update { $0.remove(item.id, on: Day()) }
            }
        } message: { _ in
            Text("Earlier dates will stay in your history.")
        }
    }

    private func saveDraft(_ draft: ItemDraft) {
        let saved = session.update { list in
            if let id = draft.id {
                list.reflect(draft.reflection, on: id)
            } else {
                list.add(draft.action, on: Day(), reflection: draft.reflection)
            }
        }
        if saved { self.draft = nil }
    }

    private var bar: some View {
        HStack(spacing: 8) {
            Image(systemName: "checkmark.circle")
                .font(.title2.bold())
                .foregroundStyle(Color.white)
            Text("Do Not").font(.title3.bold())
            Spacer()
            Button(action: session.lock) {
                Image(systemName: "lock.fill")
                    .foregroundStyle(.white)
                    .frame(width: 38, height: 38)
                    .background(Color.surface, in: Circle())
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Lock list")
        }
        .padding(.horizontal, 20)
        .padding(.top, 8)
    }

    private var todayView: some View {
        let items = session.list.items(on: today)
        let recorded = items.filter { $0.outcomes[today] != nil }.count
        return VStack(spacing: 0) {
            bar
            List {
                HStack {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Today").font(.largeTitle.bold())
                        Text(today.date, format: .dateTime.weekday(.wide).month(.wide).day())
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    if !items.isEmpty {
                        ZStack {
                            Circle().stroke(Color.surface, lineWidth: 6)
                            Circle().trim(from: 0, to: Double(recorded) / Double(items.count))
                                .stroke(Color.white, style: .init(lineWidth: 6, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                            Text("\(recorded)/\(items.count)")
                                .font(.headline.monospacedDigit())
                                .minimumScaleFactor(0.5)
                                .lineLimit(1)
                                .padding(6)
                        }
                        .frame(width: 64, height: 64)
                        .padding(.trailing, 4)
                        .accessibilityLabel("\(recorded) of \(items.count) recorded")
                    }
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 4, trailing: 0))

                Section {
                    ForEach(items) { item in
                        row(item, on: today)
                            .swipeActions {
                                Button("Remove", systemImage: "trash", role: .destructive) { removal = item }
                            }
                    }
                    Button { draft = ItemDraft() } label: {
                        Label("Add item", systemImage: "plus")
                            .font(.body.weight(.semibold))
                            .frame(minHeight: 40)
                    }
                    .listRowBackground(Color.surface)
                } footer: {
                    if items.isEmpty {
                        Text("Add something you want to avoid each day.")
                            .font(.subheadline)
                            .padding(.top, 6)
                    } else {
                        HStack(spacing: 22) {
                            Label("I did it", systemImage: "hand.thumbsdown")
                            Label("I avoided it", systemImage: "hand.thumbsup")
                        }
                        .font(.subheadline)
                        .padding(.top, 8)
                    }
                }
            }
            .scrollContentBackground(.hidden)
        }
    }

    private var historyView: some View {
        let days = session.list.history(through: today)
        return VStack(alignment: .leading, spacing: 0) {
            bar
            Text("History")
                .font(.largeTitle.bold())
                .padding(.horizontal, 20)
                .padding(.top, 24)
                .padding(.bottom, 18)
            if days.isEmpty {
                ContentUnavailableView("No history yet", systemImage: "calendar",
                                       description: Text("Add an item in Today to start tracking."))
            } else {
                List(days, id: \.self) { day in
                    let items = session.list.items(on: day)
                    Section {
                        if items.isEmpty {
                            Text("No items").foregroundStyle(.secondary)
                                .listRowBackground(Color.surface)
                        }
                        ForEach(items) { item in row(item, on: day) }
                    } header: {
                        HStack {
                            Text(day.date, format: .dateTime.weekday().month().day().year())
                                .font(.headline)
                                .foregroundStyle(.white)
                            Spacer()
                            Text("\(items.filter { $0.outcomes[day] != nil }.count)/\(items.count)")
                                .monospacedDigit()
                                .foregroundStyle(Color.white)
                        }
                        .textCase(nil)
                        .listRowInsets(EdgeInsets())
                        .padding(.bottom, 4)
                    }
                }
                .scrollContentBackground(.hidden)
            }
        }
    }

    private func row(_ item: Checklist.Item, on day: Day) -> some View {
        HStack(spacing: 4) {
            Button { draft = ItemDraft(id: item.id, action: item.action, reflection: item.reflection) } label: {
                Text("Do not \(item.action)")
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .accessibilityHint("View or edit your reflections")
            thumb(.didIt, item: item, day: day)
            thumb(.avoided, item: item, day: day)
        }
        .buttonStyle(.plain)
        .listRowBackground(cardBackground(for: item.outcomes[day]))
        .listRowInsets(EdgeInsets(top: 9, leading: 16, bottom: 9, trailing: 8))
    }

    private func cardBackground(for outcome: Checklist.Outcome?) -> Color {
        switch outcome {
        case .avoided: Color(red: 0.07, green: 0.20, blue: 0.12)
        case .didIt: Color(red: 0.23, green: 0.09, blue: 0.09)
        case nil: .surface
        }
    }

    private func thumb(_ outcome: Checklist.Outcome, item: Checklist.Item, day: Day) -> some View {
        let selected = item.outcomes[day] == outcome
        let avoided = outcome == .avoided
        let color = avoided ? Color.green : Color.red
        let symbol = avoided ? "hand.thumbsup" : "hand.thumbsdown"
        return Button {
            session.update { $0.toggle(outcome, for: item.id, on: day) }
        } label: {
            Image(systemName: differentiateWithoutColor && selected ? symbol + ".fill" : symbol)
                .font(.system(size: 19, weight: .medium))
                .foregroundStyle(color)
                .frame(width: 36, height: 36)
                .background(color.opacity(0.10), in: Circle())
                .background(Color.surface, in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(avoided ? "I avoided it, \(item.action)" : "I did it, \(item.action)")
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityHint(selected ? "Tap again to clear" : "")
    }
}

private struct ItemDraft {
    var id: UUID?
    var action = ""
    var reflection = Checklist.Reflection()
}

private struct ItemEditor: View {
    @FocusState private var actionFocused: Bool
    @State var draft: ItemDraft
    let cancel: () -> Void
    let save: (ItemDraft) -> Void

    private var isNew: Bool { draft.id == nil }

    var body: some View {
        Form {
            Section {
                if isNew {
                    HStack {
                        Text("Do not").fontWeight(.semibold)
                        TextField("watch YouTube", text: $draft.action)
                            .accessibilityLabel("Action")
                            .textInputAutocapitalization(.never)
                            .focused($actionFocused)
                            .submitLabel(.done)
                    }
                    .frame(minHeight: 40)
                } else {
                    Text("Do not \(draft.action)").font(.headline).padding(.vertical, 6)
                }
            }
            question("How does doing it make you feel?", answer: $draft.reflection.feeling)
            question("Why do you want to stop doing it?", answer: $draft.reflection.reason)
        }
        .autocorrectionDisabled()
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(isNew ? "New item" : "Reflection")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel", action: cancel)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(isNew ? "Add" : "Save") { save(draft) }
                    .disabled(isNew && Checklist.action(from: draft.action).isEmpty)
            }
        }
        .onAppear { actionFocused = isNew }
    }

    private func question(_ prompt: String, answer: Binding<String>) -> some View {
        Section {
            TextField("Optional", text: answer, axis: .vertical)
                .lineLimit(2...6)
                .accessibilityLabel(prompt)
        } header: {
            Text(prompt)
                .textCase(nil)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white)
                .accessibilityHidden(true)
        }
    }
}
