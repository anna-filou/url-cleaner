const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { readRules, parseRules, cleanURL } = require('./cleaner');
const base = 'https://example.com/';
const netlify = 'https://api.netlify.com/auth?provider=github&site_id=test&tracking_session_id=demo&login=true&redirect=https%3A%2F%2Fapp.netlify.com';
const clean = (rules, input) => cleanURL(input, parseRules(rules));

test('query prefixes are aliases, exact names ignore case and position', () => {
  for (const prefix of ['?', '&']) {
    assert.equal(clean(prefix + 'si', base + '?SI=x&site_id=a&si=y&signature=b#si=z'),
      base + '?site_id=a&signature=b#si=z');
  }
  assert.equal(clean('ref\nth', base + '?theme=b&referrer=1&th=1&ref=y'), base + '?theme=b&referrer=1');
});

test('wildcards are explicit, special characters are literal and retained bytes stay intact', () => {
  assert.equal(clean('utm_*\na.b', base + '?utm_one=x&aXb=1&a.b=0&%75tm_two=x&q=%2f+%20&q=2#top'),
    base + '?aXb=1&q=%2f+%20&q=2#top');
});

test('truncate only within the section and keep protected fields', () => {
  assert.equal(clean('ref~\n!keep', base + '?a=1&ref=2&b=3&keep=4&c=5#ok'), base + '?a=1&keep=4#ok');
  assert.equal(clean('#ref~', base + '?ref=1#a=2&ref=3&b=4'), base + '?ref=1#a=2');
  assert.equal(clean('#ref', base + '#ref=3&b=4'), base + '#b=4');
  assert.equal(clean('*', base + '#/route?a=1&ref=x'), base + '#/route?a=1&ref=x');
});

test('host scopes respect domain boundaries, exact host opt-out and path prefixes', () => {
  for (const host of ['netlify.com', 'www.netlify.com', 'a.b.netlify.com', 'notnetlify.com', 'netlify.com.example']) {
    const root = 'https://' + host + '/';
    const input = root + '?si=x';
    assert.equal(clean('!netlify.com\nsi', input), /(^|\.)netlify\.com$/.test(host) ? input : root);
    assert.equal(clean('!=netlify.com\nsi', input), host === 'netlify.com' ? input : root);
  }
  assert.equal(clean('youtube.com:?si', 'https://m.youtube.com/?si=x&t=1'), 'https://m.youtube.com/?t=1');
  assert.equal(clean('si\n!youtu.be:?si', 'https://youtu.be/?si=x#si=y'), 'https://youtu.be/?si=x');
  const checkout = 'https://www.amazon.de/checkout/item?ref=x';
  assert.equal(clean('!amazon.de/checkout/\nref', checkout), checkout);
});

test('login paths and auth fields bypass even destructive wildcard rules', () => {
  for (const input of [netlify, 'https://app.netlify.com/auth#access_token=demo',
    base + 'oauth2/authorize?si=x', base + 'login?ref=x', base + 'sso/callback?ref=a',
    base + '?ref=a&code=demo&state=1', base + '?ref=a#access_token=x',
    base + '?ref=a#/signin?ref=2', base + '?ref=a&code_challenge=x',
    base + '?ref=a&%72edirect_uri=x', base + '?SAMLResponse=x&ref=a']) {
    assert.equal(cleanURL(input, parseRules('*~'), assert.fail), input);
  }
  assert.equal(clean('si', base + 'author?si=x'), base + 'author');
});

test('legacy single removal stays single, empty settings and new suffixes survive', () => {
  const rules = 'ref~ // test\n// skip~\nexample.com:?x~\n?si';
  const migrated = readRules({ rules });
  assert.equal(migrated, 'ref // test\n// skip~\nexample.com:?x\n?si');
  assert.equal(clean(migrated, base + '?ref=1&x=2&si=3&ok=4'), base + '?ok=4');
  assert.equal(readRules({ rules, rulesV2: 'ref~' }), 'ref~');
  assert.equal(readRules({ rules, rulesV2: '' }), '');
});

test('worker handles redirects, storage changes and clipboard requests without logging values', async () => {
  const logs = [], updates = [];
  const event = () => ({ addListener(fn) { this.run = fn; } });
  const settings = { rules: '?si' };
  const chrome = {
    storage: { sync: { get: async () => settings }, onChanged: event() },
    runtime: { onMessage: event(), onInstalled: event() }, contextMenus: { onClicked: event() },
    action: { onClicked: event() },
    tabs: { update: (id, { url }) => updates.push(url) },
    webNavigation: { onBeforeNavigate: event(), onCommitted: event() }
  };
  const context = vm.createContext({ chrome, URL, console: { info: (...args) => logs.push(args) },
    setTimeout() {}, importScripts: run });
  function run(file) { vm.runInContext(fs.readFileSync(file, 'utf8'), context); }
  run('background.js');
  const nav = { frameId: 0, tabId: 1, transitionType: 'link' };
  await chrome.webNavigation.onBeforeNavigate.run({ ...nav, url: netlify });
  await chrome.webNavigation.onBeforeNavigate.run({ ...nav, url: base + '?si=secret&t=1' });
  assert.deepEqual(updates, [base + '?t=1']);
  assert.equal(logs.length, 0);
  Object.assign(settings, { rulesV2: '?ref~', debug: true });
  chrome.storage.onChanged.run({ rulesV2: {} }, 'sync');
  chrome.webNavigation.onCommitted.run({ ...nav, url: base + '?ref=secret&t=hidden' });
  const copy = url => new Promise(resolve => chrome.runtime.onMessage.run({ action: 'cleanURL', url }, {}, resolve));
  assert.equal((await copy(netlify)).cleanedURL, netlify);
  assert.equal((await copy(base + '?ref=secret')).cleanedURL, base);
  assert.deepEqual(updates, [base + '?t=1', base]);
  assert.equal(logs.length, 3);
  assert.match(JSON.stringify(logs), /\?ref~/);
  assert.doesNotMatch(JSON.stringify(logs), /secret|hidden|https/);
});

test('domain wildcards respect ICANN suffixes, label boundaries and exact hosts', () => {
  for (const host of ['amazon.de', 'www.amazon.com', 'm.shop.amazon.co.jp', 'amazon.co.uk', 'amazon.com.au']) {
    const root = 'https://' + host + '/';
    assert.equal(clean('amazon.*:?pd_rd_*', root + '?pd_rd_w=x&id=2'), root + '?id=2');
    assert.equal(clean('!=amazon.*\nref', root + '?ref=x'), /^(www|m)\./.test(host) ? root : root + '?ref=x');
  }
  for (const host of ['notamazon.de', 'amazon.example.com', 'amazon.com.example.org', 'amazon.localhost', 'amazon.github.io']) {
    const url = 'https://' + host + '/?ref=x';
    assert.equal(clean('amazon.*:ref', url), url);
  }
  assert.equal(clean('ref\n!ebay.*:?ref', 'https://www.ebay.co.uk/?ref=x#ref=y'), 'https://www.ebay.co.uk/?ref=x');
  assert.equal(clean('www.*:ref', 'https://www.ck/?ref=x'), 'https://www.ck/');
  assert.equal(clean('shop.*:ref', 'https://shop.test.ck/?ref=x'), 'https://shop.test.ck/');
});

test('paste-ready rules handle Amazon checkout, eBay, Magnific and Freepik', () => {
  const rules = parseRules(fs.readFileSync(__dirname + '/rules.txt', 'utf8'));
  const check = (root, suffix, expected = '') => assert.equal(cleanURL(root + suffix, rules), root + expected);
  check('https://www.amazon.co.jp/', '?crid=1&pd_rd_w=x&keep=2', '?keep=2');
  check('https://www.amazon.co.jp/checkout/', '?crid=1', '?crid=1');
  check('https://www.ebay.de/', '?_trksid=1');
  check('https://www.magnific.com/', '#fromView=abc');
  check('https://www.freepik.com/', '#fromView=abc');
  check(base, '#fromView=abc', '#fromView=abc');
});

test('skip plain links and defer the worker suffix index until a possible match', () => {
  const worker = vm.createContext({ URL });
  for (const file of ['suffixes.js', 'cleaner.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), worker);
  }
  const rules = worker.parseRules('amazon.*:?crid\nref');
  const plain = 'https://www.amazon.co.jp/path';
  assert.equal(worker.cleanURL(plain, rules), plain);
  assert.equal(worker.cleanURL(base + '?ref=x', rules), base);
  assert.equal(vm.runInContext('suffixes', worker), undefined);
  assert.equal(worker.cleanURL(plain + '?crid=x', rules), plain);
  assert.equal(vm.runInContext('suffixes instanceof Set', worker), true);
});

test('example rules clean GitHub and Netlify links while preserving authentication', () => {
  const rules = parseRules(fs.readFileSync(__dirname + '/rules.txt', 'utf8'));
  for (const link of ['https://github.com/Locotir/nexo', 'https://www.netlify.com/blog/']) {
    assert.equal(cleanURL(link + '?utm_source=newsletter&keep=1', rules), link + '?keep=1');
  }
  for (const login of [netlify, 'https://github.com/login/oauth/authorize?client_id=demo']) {
    const link = login + '&utm_source=newsletter';
    assert.equal(cleanURL(link, rules), link);
  }
});

test('Copy clean link uses the link target and current rules without navigating', async () => {
  const menus = [], writes = [];
  const event = () => ({ addListener(fn) { this.run = fn; } });
  const settings = { rulesV2: 'utm_*\n!example.org' };
  const chrome = {
    storage: { sync: { get: async () => settings }, onChanged: event() },
    runtime: { onMessage: event(), onInstalled: event() },
    action: { onClicked: event() },
    contextMenus: { onClicked: event(), create: item => menus.push(item) },
    webNavigation: { onBeforeNavigate: event(), onCommitted: event() }
  };
  const navigator = {};
  const context = vm.createContext({ chrome, navigator, URL, importScripts: run });
  function run(file) { vm.runInContext(fs.readFileSync(file, 'utf8'), context); }
  run('background.js');
  chrome.runtime.onInstalled.run();
  assert.equal(menus.length, 0);
  navigator.clipboard = { writeText: async text => writes.push(text) };
  chrome.runtime.onInstalled.run();
  assert.equal(menus.length, 1);
  assert.equal(menus[0].title, 'Copy clean link');
  assert.deepEqual([...menus[0].contexts], ['link']);
  const click = (linkUrl, menuItemId = menus[0].id) =>
    chrome.contextMenus.onClicked.run({ menuItemId, linkUrl, pageUrl: 'https://other.example/' });
  await click(base + '?utm_source=news&id=42#top');
  await click(base);
  await click('https://example.org/?utm_medium=email');
  await click(netlify + '&utm_source=x');
  await click('mailto:test@example.com');
  await click(undefined);
  await click(base, 'other');
  settings.rulesV2 = '?ref';
  chrome.storage.onChanged.run({ rulesV2: {} }, 'sync');
  await click(base + '?ref=demo');
  assert.deepEqual(writes, [base + '?id=42#top', base, 'https://example.org/?utm_medium=email',
    netlify + '&utm_source=x', base]);
});
