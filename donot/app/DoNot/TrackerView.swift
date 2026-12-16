import SwiftUI

struct TrackerView: View {
    @Bindable var session: Session
    @State private var today = Day()
    @State private var adding = false
    @State private var removal: Checklist.Item?

    var body: some View {
        Group {
            if adding {
                AddItemView { text in
                    if let text, !session.update({ $0.add(text, on: Day()) }) { return }
                    adding = false
                }
            } else {
                TabView {
                    todayView.tabItem { Label("Today", systemImage: "checklist") }
                    historyView.tabItem { Label("History", systemImage: "calendar") }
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

    private var bar: some View {
        HStack(spacing: 8) {
            Image(systemName: "checkmark.circle")
                .font(.title2.bold())
                .foregroundStyle(Color.lime)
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
        let checked = items.filter { $0.checks.contains(today) }.count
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
                            Circle().trim(from: 0, to: Double(checked) / Double(items.count))
                                .stroke(Color.lime, style: .init(lineWidth: 6, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                            Text("\(checked)/\(items.count)")
                                .font(.headline.monospacedDigit())
                                .minimumScaleFactor(0.5)
                                .lineLimit(1)
                                .padding(6)
                        }
                        .frame(width: 64, height: 64)
                        .padding(.trailing, 4)
                        .accessibilityLabel("\(checked) of \(items.count) checked")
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
                    Button { adding = true } label: {
                        Label("Add item", systemImage: "plus")
                            .font(.body.weight(.semibold))
                            .frame(minHeight: 40)
                    }
                } footer: {
                    Text(items.isEmpty ? "Add something you want to avoid each day." :
                            "Check an item if you didn’t do it today.")
                        .font(.subheadline)
                        .padding(.top, 6)
                }
                .listRowBackground(Color.surface)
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
                        }
                        ForEach(items) { item in row(item, on: day) }
                    } header: {
                        HStack {
                            Text(day.date, format: .dateTime.weekday().month().day().year())
                                .font(.headline)
                                .foregroundStyle(.white)
                            Spacer()
                            Text("\(items.filter { $0.checks.contains(day) }.count)/\(items.count)")
                                .monospacedDigit()
                                .foregroundStyle(Color.lime)
                        }
                        .textCase(nil)
                        .listRowInsets(EdgeInsets())
                        .padding(.bottom, 4)
                    }
                    .listRowBackground(Color.surface)
                }
                .scrollContentBackground(.hidden)
            }
        }
    }

    private func row(_ item: Checklist.Item, on day: Day) -> some View {
        let checked = item.checks.contains(day)
        return Button {
            session.update { $0.toggle(item.id, on: day) }
        } label: {
            HStack(spacing: 14) {
                Image(systemName: checked ? "checkmark.square.fill" : "square")
                    .font(.system(size: 25, weight: .medium))
                    .foregroundStyle(checked ? Color.lime : Color(white: 0.5))
                Text("Do not \(item.action)")
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .frame(minHeight: 40)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Do not \(item.action)")
        .accessibilityValue(checked ? "Checked, avoided" : "Unmarked")
    }
}

private struct AddItemView: View {
    let finish: (String?) -> Void
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        let action = Checklist.action(from: text)
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Text("Do not").fontWeight(.semibold)
                        TextField("watch YouTube", text: $text)
                            .accessibilityLabel("Action")
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focused)
                            .submitLabel(.done)
                            .onSubmit { if !action.isEmpty { finish(text) } }
                    }
                    .frame(minHeight: 40)
                } footer: {
                    Text("This item will appear every day starting today.")
                }
            }
            .navigationTitle("New item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { finish(nil) }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { finish(text) }.disabled(action.isEmpty)
                }
            }
            .onAppear { focused = true }
        }
    }
}
