// Page-owned copy buttons use the page's Clipboard API. Keep the original
// permission checks, and leave the browser's own copy command alone.
(() => {
  const clipboard = navigator.clipboard;
  if (!clipboard) return;
  const { port1, port2 } = new MessageChannel();
  const connect = new MessageEvent('url-cleaner-connect', { ports: [port2], cancelable: true });
  if (window.dispatchEvent(connect)) return;

  let nextId = 0;
  const pending = new Map();
  port1.onmessage = ({ data }) => {
    const finish = pending.get(data.id);
    if (finish) finish(data.url);
  };

  function cleanURL(url) {
    return new Promise(resolve => {
      const id = ++nextId;
      const timer = setTimeout(() => finish(url), 5000);
      function finish(result) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(typeof result === 'string' ? result : url);
      }
      pending.set(id, finish);
      port1.postMessage({ id, url });
    });
  }

  async function cleanText(text) {
    const parts = text.split(/(https?:\/\/[^\s]+)/gi);
    // Keep prose local, including when several URLs share a paragraph.
    for (let i = 1; i < parts.length; i += 2) {
      if (/[?#]/.test(parts[i])) parts[i] = await cleanURL(parts[i]);
    }
    return parts.join('');
  }

  const writeText = clipboard.writeText;
  if (writeText) clipboard.writeText = function(text) {
    if (typeof text !== 'string' || !/https?:\/\/\S*[?#]/i.test(text)) {
      return writeText.call(this, text);
    }
    return cleanText(text).then(cleaned => writeText.call(this, cleaned));
  };

  async function cleanItem(item) {
    if (!item.types.includes('text/plain')) return item;
    try {
      const original = await item.getType('text/plain');
      const text = await original.text();
      const cleaned = await cleanText(text);
      if (text === cleaned) return item;
      const formats = {};
      for (const type of item.types) {
        formats[type] = type === 'text/plain'
          ? new Blob([cleaned], { type: original.type || type })
          : await item.getType(type);
      }
      return new ClipboardItem(formats, { presentationStyle: item.presentationStyle });
    } catch {
      return item;
    }
  }

  const write = clipboard.write;
  if (write && typeof ClipboardItem !== 'undefined') clipboard.write = function(data) {
    const items = data instanceof ClipboardItem ? [data] : data;
    if (!Array.isArray(items) || !items.every(item => item instanceof ClipboardItem)) {
      return write.call(this, data);
    }
    return Promise.all(items.map(cleanItem)).then(cleaned => write.call(this, cleaned));
  };
})();
