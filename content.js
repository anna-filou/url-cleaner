// Runs in the extension's isolated world. A copy event has to be changed
// before it returns, so keep settings ready but compile only on a URL copy.
(() => {
  let settings;

  function refresh() {
    chrome.storage.sync.get(['rules', 'rulesV2', 'debug']).then(value => {
      settings = { text: readRules(value), debug: value.debug };
    }).catch(() => { settings = undefined; });
  }
  refresh();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && (changes.rules || changes.rulesV2 || changes.debug)) refresh();
  });

  function cleanSelection(text) {
    let rules;
    return text.replace(/https?:\/\/[^\s]+/gi, url => {
      if (!url.includes('?') && !url.includes('#')) return url;
      rules ??= parseRules(settings.text);
      return cleanURL(url, rules, settings.debug ? removal => {
        chrome.runtime.sendMessage({ action: 'logRemoval', removal }).catch(() => {});
      } : null);
    });
  }

  window.addEventListener('copy', event => {
    if (!event.isTrusted || event.defaultPrevented || !event.clipboardData ||
        !settings || !chrome.runtime.id) return;
    const field = event.target;
    let text;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      if (field.type === 'password' || field.selectionStart == null) return;
      text = field.value.slice(field.selectionStart, field.selectionEnd);
    } else {
      text = window.getSelection()?.toString();
    }
    if (!text) return;
    const cleaned = cleanSelection(text);
    if (cleaned === text) return;
    event.clipboardData.setData('text/plain', cleaned);
    event.preventDefault();
  });

  // Connect once at document_start. No copied text travels on window messages.
  window.addEventListener('url-cleaner-connect', event => {
    const port = event.ports?.[0];
    if (!port) return;
    port.onmessage = async ({ data }) => {
      const { id, url } = data || {};
      if (!Number.isSafeInteger(id) || typeof url !== 'string' || !/^https?:\/\/\S+$/i.test(url)) return;
      let result = url;
      try {
        const response = await chrome.runtime.sendMessage({ action: 'cleanURL', url });
        result = response.cleanedURL;
      } catch {
        // An extension reload can invalidate a page's isolated context.
      }
      port.postMessage({ id, url: result });
    };
    event.preventDefault();
  }, { once: true });
})();
