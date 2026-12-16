globalThis.deaddictYoutube = (() => {
  const groups = {
    "Watching": [
      ["related", "Recommended Videos", true, "ytd-watch-flexy #related, ytd-watch-grid #related, #related ytd-watch-next-secondary-results-renderer"],
      ["comments", "Comments", false, "ytd-watch-flexy #comments, ytd-comments#comments, ytd-watch-grid #comments"],
      ["chat", "Live Chat", false, "ytd-watch-flexy #chat-container, ytd-live-chat-frame"],
      ["end", "End Screen Suggestions", true, ".ytp-ce-element, .ytp-endscreen-content, .ytp-autonav-endscreen-upnext-container"]
    ],
    "Browsing": [
      ["home", "Home Feed", true, "ytd-browse[page-subtype='home']"],
      ["shorts", "Shorts", true, `
        ytd-reel-shelf-renderer, ytd-shorts, ytd-rich-section-renderer:has([is-shorts]),
        ytd-rich-item-renderer:has(a[href^="/shorts/"]),
        ytd-video-renderer:has(a[href^="/shorts/"]),
        ytd-guide-entry-renderer:has(a[href^="/shorts"]),
        ytd-mini-guide-entry-renderer:has(a[href^="/shorts"]),
        yt-tab-shape[tab-title="Shorts"], yt-shorts-lockup-view-model,
        ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2`],
      ["subscriptions", "Subscriptions Feed", false, "ytd-browse[page-subtype='subscriptions']"],
      ["notifications", "Notification Bell", false, "ytd-notification-topbar-button-renderer"],
      ["suggestions", "Search Suggestions", false, ".ytSearchboxComponentSuggestionsContainer, .ytSearchboxComponentSuggestionsContainerWrapper, .gstl_50, yt-searchbox [role='listbox']"]
    ]
  };

  const features = Object.values(groups).flat();
  const defaults = Object.fromEntries(features.map(([id, , enabled]) => [id, enabled]));
  defaults.blocked = false;
  return { groups, features, defaults };
})();
