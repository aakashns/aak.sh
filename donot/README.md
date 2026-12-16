# Do Not

A private iPhone checklist for things you want to avoid each day. [donot.aak.sh](https://donot.aak.sh/)

## Run on iPhone

1. Open [DoNot.xcodeproj](app/DoNot.xcodeproj) in Xcode 26.3 or later.
2. Choose the DoNot target and select your team in Signing & Capabilities. If Xcode needs a unique bundle identifier, set one before the first run and keep it the same for future builds.
3. Select an iPhone running iOS 17 or later with a passcode set. Press Run.

Tap **Unlock** and use Face ID, Touch ID or your iPhone passcode. Add an action such as “hit snooze”. You can also write down how doing it makes you feel and why you want to stop. Tap the item name on any date to read or change these answers. They belong to the item across all dates.

Tap the green **thumbs up** if you avoided it or the red **thumbs down** if you did it. Tap the selected thumb again to clear it. The progress ring counts items you recorded either way. Each day starts fresh at local midnight. Checks from version 0.1.0 become thumbs up and unchecked days stay unmarked.

Scroll down from **Today** to see earlier dates from newest to oldest, including days you missed. Tap a thumb to correct a past entry. Swipe left on a Today row to remove it from today onward. Earlier dates stay in the feed.

## Privacy

The app encrypts the entire list, reflections and daily history with AES-256-GCM before each atomic file write. The file uses complete iOS file protection and its directory is excluded from backups. A random key is stored in the device Keychain with user presence required and `kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`. See [Apple’s Keychain documentation](https://developer.apple.com/documentation/localauthentication/accessing-keychain-items-with-face-id-or-touch-id).

Do Not hides the list while inactive and drops the open list and key when backgrounded or manually locked. There is no account, network service, sync or recovery key. **Removing your iPhone passcode, deleting the app or losing the phone can permanently erase access to your history.** Changing the passcode through Settings is different from removing it.

## Tests

With an installed simulator runtime, choose the DoNot scheme and press Command-U. For example, from this directory:

```sh
xcodebuild -project app/DoNot.xcodeproj -scheme DoNot \
  -destination 'platform=iOS Simulator,name=iPhone 16 Pro' \
  -parallel-testing-enabled NO test
```

The simulator UI test uses a dummy entry and the simulator's passcode prompt. Turn off **Features → Face ID → Enrolled** for that test. For a biometric check, enable enrollment, tap Unlock and use **Features → Face ID → Matching Face** or **Non-matching Face**. Check device authentication again on a physical phone before relying on it for sensitive information.

## Site

[site/public](site/public) is a static project page. It has no access to app data. Follow the [shared deployment instructions](../www/deploy/README.md) after merge, including the Cloudflare Tunnel route and DNS record for `donot.aak.sh`.
