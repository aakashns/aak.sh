globalThis.deaddictSites = (() => {
  const youtube = {
    "Watching": [
      ["related", "Hide Recommended Videos", true, "ytd-watch-flexy #related, ytd-watch-grid #related, #related ytd-watch-next-secondary-results-renderer"],
      ["comments", "Hide Comments", false, "ytd-watch-flexy #comments, ytd-comments#comments, ytd-watch-grid #comments"],
      ["chat", "Hide Live Chat", false, "ytd-watch-flexy #chat-container, ytd-live-chat-frame"],
      ["end", "Hide End Screen Suggestions", true, ".ytp-ce-element, .ytp-endscreen-content, .ytp-autonav-endscreen-upnext-container"]
    ],
    "Browsing": [
      ["home", "Hide Home Feed", true, "ytd-browse[page-subtype='home']"],
      ["shorts", "Hide Shorts", true, `
        ytd-reel-shelf-renderer, ytd-shorts, ytd-rich-section-renderer:has([is-shorts]),
        ytd-rich-item-renderer:has(a[href^="/shorts/"]),
        ytd-video-renderer:has(a[href^="/shorts/"]),
        ytd-guide-entry-renderer:has(a[href^="/shorts"]),
        ytd-mini-guide-entry-renderer:has(a[href^="/shorts"]),
        yt-tab-shape[tab-title="Shorts"], yt-shorts-lockup-view-model,
        ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2`],
      ["subscriptions", "Hide Subscriptions Feed", false, "ytd-browse[page-subtype='subscriptions']"],
      ["notifications", "Hide Notification Bell", false, "ytd-notification-topbar-button-renderer"],
      ["suggestions", "Hide Search Suggestions", false, ".ytSearchboxComponentSuggestionsContainer, .ytSearchboxComponentSuggestionsContainerWrapper, .gstl_50, yt-searchbox [role='listbox']"]
    ]
  };

  function newsSite(name, prefix, comments, pointsLabel) {
    return site(name, {
      "Browsing": [
        [prefix + "Comments", "Hide Comments", false, comments],
        [prefix + "Points", pointsLabel, false, ".score"]
      ],
      "Time today": [
        [prefix + "Timer", "Show Timer", false]
      ]
    }, prefix + "Blocked", prefix + "Timer");
  }

  const hackerNews = newsSite("Hacker News", "hn", `
    .deaddict-separator, .comment-tree, .comtr, .athing:has(.comment), .comment, .commtext,
    form[action$="comment"], a[href^="newcomments"], a[href^="threads"],
    .subline > a[href^="item?"], .subtext > a[href^="item?"]`,
    "Hide Points");

  const lobsters = newsSite("Lobsters", "lobsters", `
    .comments_label, .mobile_comments, .comments, .comment, .comment_text,
    .comment_form_container, form[action="/comments"], nav a[href="/comments"]`,
    "Hide Upvote Counts");

  function site(name, groups, blockKey, timerKey) {
    const features = Object.values(groups).flat();
    const defaults = Object.fromEntries(features.map(([id, , enabled]) => [id, enabled]));
    defaults[blockKey] = false;
    const cornerKey = timerKey && timerKey + "Corner";
    if (cornerKey) defaults[cornerKey] = "top-right";
    return { name, groups, features, defaults, blockKey, timerKey, cornerKey };
  }

  // Keep YouTube's original storage keys across upgrades.
  return {
    "www.youtube.com": site("YouTube", youtube, "blocked"),
    "news.ycombinator.com": hackerNews,
    "lobste.rs": lobsters
  };
})();
