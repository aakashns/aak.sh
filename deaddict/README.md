# Deaddict

A free Chrome extension for trimming distractions one feature at a time. YouTube is the first tab.

## Load locally in Chrome

1. Extract the ZIP to a folder you can keep, or clone this repository.
2. Open `chrome://extensions` and enable **Developer mode** in the top right.
3. Click **Load unpacked** and select the folder containing `manifest.json`. For the ZIP, choose the extracted folder. For the repository, choose `deaddict/extension`.
4. Pin Deaddict from Chrome’s Extensions menu. Deaddict attaches to open YouTube tabs automatically.
5. Click the Deaddict icon. A white switch means that feature is hidden. Changes apply immediately.

To update, replace the files in the same folder, click **Reload** on Deaddict’s card in `chrome://extensions`. When upgrading from 0.1.0, refresh existing YouTube tabs once to clear old styles.

## YouTube

By default, Deaddict hides the home feed, Shorts, recommended videos beside the player, and end screen suggestions. Opening a Shorts link sends you to YouTube Home. Search and regular video links still work.

You can also hide the subscriptions feed, notification bell, search suggestions, comments, and live chat. **Pause** shows everything until you resume. **Restore defaults** resets all switches and resumes blocking.

This version targets desktop www.youtube.com. It hides page elements and leaves YouTube’s autoplay setting alone. YouTube layout experiments can affect individual controls.

Settings stay in Chrome’s local extension storage. No account, analytics, external services, or build step.

## Website and releases

Serve only `site/public` at [deaddict.aak.sh](https://deaddict.aak.sh/) using [the Caddy block](site/Caddyfile). The privacy policy is at [/privacy/](https://deaddict.aak.sh/privacy/).

Bump the version in `extension/manifest.json` and the download URL in `site/public/index.html` together. Run `deaddict/package.sh /tmp/deaddict.zip` from the repository root with Bash, Node, jq, zip and unzip installed. The [release workflow](../.github/workflows/deaddict-release.yml) checks the package on PRs. Merging to main publishes the ZIP and SHA-256 checksum under `deaddict-v<version>` on GitHub.

### Chrome Web Store

1. Upload the first GitHub release ZIP in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). Complete the listing, privacy disclosures and distribution settings, then submit the first release manually. The [API](https://developer.chrome.com/docs/webstore/using-api) only updates existing items.
2. Enable the Chrome Web Store API and [link a dedicated service account](https://developer.chrome.com/docs/webstore/service-accounts) to the publisher. This grants access to the publisher’s other items too.
3. Configure [Workload Identity Federation](https://github.com/google-github-actions/auth#workload-identity-federation-through-a-service-account) for GitHub Actions. Restrict trust to this repository, the release workflow and refs/heads/main. Allow that identity to impersonate the linked service account with roles/iam.workloadIdentityUser. No JSON key is needed.
4. Set GitHub repository variables `DEADDICT_WIF_PROVIDER` (full provider resource name), `DEADDICT_SERVICE_ACCOUNT` (email), `DEADDICT_PUBLISHER_ID` and `DEADDICT_ITEM_ID` (from the dashboard).
5. For the next version, run **Deaddict release** on main with **Submit this release** checked. To submit every new release automatically, set `DEADDICT_AUTO_SUBMIT` to `true`. Leave it unset for manual submissions.

The workflow uploads the verified GitHub release ZIP and requests publication after Google approval. Check review status in the dashboard. If upload or submission fails, inspect the dashboard before retrying. The GitHub release remains available independently.
