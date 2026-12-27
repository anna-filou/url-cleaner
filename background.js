importScripts('suffixes.js');
importScripts('cleaner.js');

let rules = [];
let debug = false;
function loadSettings() {
  return chrome.storage.sync.get(['rules', 'rulesV2', 'debug']).then(settings => {
    rules = parseRules(readRules(settings));
    recent.clear();
    debug = settings.debug === true;
  });
}
const recent = new Set();
let ready = loadSettings();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && (changes.rules || changes.rulesV2 || changes.debug)) {
    ready = loadSettings();
  }
});

function clean(input, source) {
  const report = debug ? removal => console.info('URL Cleaner', source, removal) : null;
  return cleanURL(input, rules, report);
}

// A committed redirect can have a different URL from the initial navigation.
const pending = new Map();
async function handleNavigation({ frameId, tabId, url }) {
  if (frameId !== 0 || tabId < 0) return;
  if (!url.includes('?') && !url.includes('#')) {
    pending.delete(tabId);
    return;
  }
  const navigation = {};
  pending.set(tabId, navigation);
  try {
    await ready;
    if (pending.get(tabId) !== navigation) return;
    const key = tabId + ':' + url;
    // Avoid fighting a site that immediately redirects back to its original URL.
    if (recent.has(key)) return;
    const cleaned = clean(url, 'navigation');
    if (cleaned === url) return;
    recent.add(key);
    setTimeout(() => recent.delete(key), 5000);
    await chrome.tabs.update(tabId, { url: cleaned });
  } catch {
    // The tab may have closed or become unavailable.
  } finally {
    if (pending.get(tabId) === navigation) pending.delete(tabId);
  }
}

const filter = { url: [{ schemes: ['http', 'https'] }] };
chrome.webNavigation.onBeforeNavigate.addListener(handleNavigation, filter);
chrome.webNavigation.onCommitted.addListener(details => {
  if (['link', 'typed', 'auto_bookmark', 'generated', 'reload'].includes(details.transitionType)) {
    handleNavigation(details);
  }
}, filter);

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'logRemoval' && debug) {
    console.info('URL Cleaner', 'clipboard', request.removal);
  }
  if (request.action === 'cleanURL') {
    ready.then(() => sendResponse({ cleanedURL: clean(request.url, 'clipboard') }))
      .catch(() => sendResponse({ cleanedURL: request.url }));
    return true;
  }
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// Chromium 157+ exposes writeText directly to extension service workers.
// Older browsers keep navigation and automatic copying without a broken menu.
const COPY_LINK = 'copy-clean-link';
chrome.runtime.onInstalled.addListener(() => {
  if (!navigator.clipboard?.writeText) return;
  chrome.contextMenus.create({
    id: COPY_LINK,
    title: 'Copy clean link',
    contexts: ['link'],
    targetUrlPatterns: ['http://*/*', 'https://*/*']
  });
});

async function copyCleanLink({ menuItemId, linkUrl }) {
  if (menuItemId !== COPY_LINK || !/^https?:\/\//i.test(linkUrl)) return;
  try {
    await ready;
    await navigator.clipboard.writeText(clean(linkUrl, 'context menu'));
  } catch {
    console.warn('URL Cleaner could not copy the link.');
  }
}
chrome.contextMenus.onClicked.addListener(copyCleanLink);
