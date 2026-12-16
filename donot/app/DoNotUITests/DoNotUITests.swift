import XCTest

@MainActor
final class DoNotUITests: XCTestCase {
    func testStartsLocked() {
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Add item"].exists)
        XCTAssertFalse(app.tabBars.firstMatch.exists)
    }

    #if targetEnvironment(simulator)
    func testDailyFlowWithSimulatedPasscode() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        let action = "test " + UUID().uuidString.prefix(6)
        let item = app.buttons["Do not " + action]

        let down = app.buttons["I did it, " + action]
        let up = app.buttons["I avoided it, " + action]
        let feeling = app.textFields["How does doing it make you feel?"]
        let reason = app.textFields["Why do you want to stop doing it?"]

        func unlock() throws {
            XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 8))
            app.buttons["Unlock"].tap()
            let auth = XCUIApplication(bundleIdentifier: "com.apple.CoreAuthUI")
            try XCTSkipUnless(auth.secureTextFields.firstMatch.waitForExistence(timeout: 5),
                              "Run on a simulator with Face ID enrollment off to exercise the passcode prompt.")
            // The simulator accepts a dummy passcode. No credentials are read from the host.
            auth.typeText("123456\n")
            XCTAssertTrue(app.buttons["Add item"].waitForExistence(timeout: 8))
        }

        app.launch()
        try unlock()
        app.buttons["Add item"].tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeText(action)
        feeling.tap()
        feeling.typeText("Restless")
        reason.tap()
        reason.typeText("Better sleep")
        app.buttons["Add"].tap()
        XCTAssertTrue(item.waitForExistence(timeout: 5))
        down.tap()
        XCTAssertTrue(down.isSelected)
        up.tap()
        XCTAssertFalse(down.isSelected)
        XCTAssertTrue(up.isSelected)
        up.tap()
        XCTAssertFalse(up.isSelected)
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        XCTAssertEqual(app.staticTexts.matching(identifier: "Today").count, 1)
        down.tap()
        item.tap()
        XCTAssertEqual(feeling.value as? String, "Restless")
        XCTAssertEqual(reason.value as? String, "Better sleep")
        reason.tap()
        reason.typeText(" tonight")
        let editedReason = try XCTUnwrap(reason.value as? String)
        XCTAssertTrue(editedReason.contains("tonight"))
        app.buttons["Save"].tap()
        XCTAssertTrue(down.isSelected)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 5))
        XCTAssertFalse(item.exists)

        app.terminate()
        app.launch()
        try unlock()
        XCTAssertTrue(down.isSelected)
        item.tap()
        XCTAssertEqual(reason.value as? String, editedReason)
        app.buttons["Cancel"].tap()
        item.swipeLeft()
        app.buttons["Remove"].firstMatch.tap()
        app.buttons["Remove item"].tap()
        XCTAssertTrue(item.waitForNonExistence(timeout: 5))
        app.buttons["Lock list"].tap()
        XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 5))
    }
    #endif
}
