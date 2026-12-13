# Deaddict

A free Chrome extension for trimming distractions one feature at a time. YouTube is the first tab.

## Load locally in Chrome

1. Extract the ZIP to a folder you can keep, or clone this repository.
2. Open `chrome://extensions` and enable **Developer mode** in the top right.
3. Click **Load unpacked** and select the folder containing `manifest.json`. For the ZIP, choose the extracted folder. For the repository, choose `deaddict/extension`.
4. Pin Deaddict from Chrome’s Extensions menu. Deaddict attaches to open YouTube tabs automatically.
5. Click the Deaddict icon. A green switch means that feature is hidden. Changes apply immediately.

To update, replace the files in the same folder, click **Reload** on Deaddict’s card in `chrome://extensions`. When upgrading from 0.1.0, refresh existing YouTube tabs once to clear old styles.

## YouTube

By default, Deaddict hides the home feed, Shorts, recommended videos beside the player, and end screen suggestions. Opening a Shorts link sends you to YouTube Home. Search and regular video links still work.

You can also hide the subscriptions feed, notification bell, search suggestions, comments, and live chat. **Pause** shows everything until you resume. **Restore defaults** resets all switches and resumes blocking.

This version targets desktop www.youtube.com. It hides page elements and leaves YouTube’s autoplay setting alone. YouTube layout experiments can affect individual controls.

Settings stay in Chrome’s local extension storage. No account, analytics, external services, or build step.
