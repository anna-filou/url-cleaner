const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { cleanURL, parseRules } = require('./cleaner');

class ClipboardItem {
  constructor(values, options = {}) {
    this.values = values;
    this.types = Object.keys(values);
    this.presentationStyle = options.presentationStyle;
  }
  async getType(type) { return this.values[type]; }
}

async function setup() {
  const storage = { rulesV2: 'ref\namazon.*:?crid' };
  const requests = [];
  const window = new EventTarget();
  const clipboard = { async writeText(text) { return text; }, async write(items) { return items; } };
  const chrome = {
    runtime: { id: 'test', async sendMessage(request) {
      requests.push(request);
      return { cleanedURL: cleanURL(request.url, parseRules(storage.rulesV2)) };
    } },
    storage: { sync: { async get() { return storage; } }, onChanged: { addListener() {} } }
  };
  let handler;
  const add = window.addEventListener.bind(window);
  window.addEventListener = (name, fn, opts) => {
    if (name === 'copy') handler = fn;
    else add(name, fn, opts);
  };
  let channel;
  const worlds = {
    ISOLATED: vm.createContext({ URL, chrome, window, document: {}, HTMLInputElement: class {}, HTMLTextAreaElement: class {} }),
    MAIN: vm.createContext({ window, navigator: { clipboard }, Blob, ClipboardItem,
      MessageEvent, setTimeout, clearTimeout, MessageChannel: class extends MessageChannel {
        constructor() { super(); channel = this; }
      } })
  };
  for (const script of require('./manifest.json').content_scripts) {
    for (const file of script.js) vm.runInContext(fs.readFileSync(file, 'utf8'), worlds[script.world]);
  }
  await new Promise(resolve => setImmediate(resolve));
  return { clipboard, requests, handler, window, close() { channel.port1.close(); channel.port2.close(); } };
}

test('copy buttons forward only candidate URLs and preserve surrounding text', async t => {
  const { clipboard, requests, close } = await setup();
  t.after(close);
  assert.equal(await clipboard.writeText('a private note https://example.com/'), 'a private note https://example.com/');
  assert.equal(requests.length, 0);
  const url = 'https://example.com/?ref=x&id=2';
  assert.equal(await clipboard.writeText('before ' + url + ' after'), 'before https://example.com/?id=2 after');
  assert.deepEqual(requests.map(r => r.url), [url]);
});

test('clipboard items keep HTML, non-text items and presentation style', async t => {
  const { clipboard, close } = await setup();
  t.after(close);
  const html = new Blob(['<b>test</b>'], { type: 'text/html' });
  const image = new ClipboardItem({ 'image/png': new Blob() });
  const item = new ClipboardItem({
    'text/plain': new Blob(['https://example.com/?ref=tracking'], { type: 'text/plain' }),
    'text/html': html
  }, { presentationStyle: 'inline' });
  const [clean, other] = await clipboard.write([item, image]);
  assert.equal(await (await clean.getType('text/plain')).text(), 'https://example.com/');
  assert.equal(await clean.getType('text/html'), html);
  assert.equal(clean.presentationStyle, 'inline');
  assert.equal(other, image);
});

test('selection cleaning is synchronous and respects site handlers and login exceptions', async t => {
  const { window, handler, requests, close } = await setup();
  t.after(close);
  const event = { isTrusted: true, clipboardData: { setData(type, value) { event.text = value; } },
    preventDefault() { this.defaultPrevented = true; } };
  window.getSelection = () => 'https://example.com/login?ref=x';
  handler(event);
  assert.equal(event.text, undefined);
  window.getSelection = () => 'https://www.amazon.co.jp/?crid=x&item=2';
  handler({ ...event, defaultPrevented: true });
  handler({ ...event, isTrusted: false });
  assert.equal(event.text, undefined);
  handler(event);
  assert.equal(event.text, 'https://www.amazon.co.jp/?item=2');
  assert.equal(event.defaultPrevented, true);
  assert.equal(requests.length, 0);
});
