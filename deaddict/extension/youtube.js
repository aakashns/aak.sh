globalThis.deaddictYoutube = (() => {
  const groups = {
    "Browsing": [
      ["home", "Home feed", true, "ytd-browse[page-subtype='home']"],
      ["shorts", "Shorts", true, `
        ytd-reel-shelf-renderer, ytd-shorts, ytd-rich-section-renderer:has([is-shorts]),
        ytd-rich-item-renderer:has(a[href^="/shorts/"]),
        ytd-video-renderer:has(a[href^="/shorts/"]),
        ytd-guide-entry-renderer:has(a[href^="/shorts"]),
        ytd-mini-guide-entry-renderer:has(a[href^="/shorts"]),
        yt-tab-shape[tab-title="Shorts"], yt-shorts-lockup-view-model,
        ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2`],
      ["subscriptions", "Subscriptions feed", false, "ytd-browse[page-subtype='subscriptions']"],
      ["notifications", "Notification bell", false, "ytd-notification-topbar-button-renderer"],
      ["suggestions", "Search suggestions", false, ".ytSearchboxComponentSuggestionsContainer, .ytSearchboxComponentSuggestionsContainerWrapper, .gstl_50, yt-searchbox [role='listbox']"]
    ],
    "Watching": [
      ["related", "Recommended videos", true, "ytd-watch-flexy #related, ytd-watch-grid #related, #related ytd-watch-next-secondary-results-renderer"],
      ["comments", "Comments", false, "ytd-watch-flexy #comments, ytd-comments#comments, ytd-watch-grid #comments"],
      ["chat", "Live chat", false, "ytd-watch-flexy #chat-container, ytd-live-chat-frame"],
      ["end", "End screen suggestions", true, ".ytp-ce-element, .ytp-endscreen-content, .ytp-autonav-endscreen-upnext-container"]
    ]
  };

  const features = Object.values(groups).flat();
  const defaults = Object.fromEntries(features.map(([id, , enabled]) => [id, enabled]));
  defaults.active = true;
  return { groups, features, defaults };
})();
