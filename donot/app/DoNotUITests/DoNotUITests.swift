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
        app.buttons["Add"].tap()
        XCTAssertTrue(item.waitForExistence(timeout: 5))
        item.tap()
        XCTAssertEqual(item.value as? String, "Checked, avoided")
        app.tabBars.buttons["History"].tap()
        XCTAssertEqual(item.value as? String, "Checked, avoided")
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 5))
        XCTAssertFalse(item.exists)

        app.terminate()
        app.launch()
        try unlock()
        XCTAssertEqual(item.value as? String, "Checked, avoided")
        item.swipeLeft()
        app.buttons["Remove"].firstMatch.tap()
        app.buttons["Remove item"].tap()
        XCTAssertTrue(item.waitForNonExistence(timeout: 5))
        app.buttons["Lock list"].tap()
        XCTAssertTrue(app.buttons["Unlock"].waitForExistence(timeout: 5))
    }
    #endif
}
