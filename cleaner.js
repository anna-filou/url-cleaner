// Shared by the service worker and the Node tests.
const DEFAULT_PARAMS = [
  'utm_source*', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'origin', 'ref', 'amazon.*:?crid // Amazon', 'gclid // Google Ads',
  'fbclid // Facebook', 'dclid // DoubleClick', 'msclkid // Microsoft/Bing',
  'twclid // Twitter/X', 'yclid // Yandex', '?spm // Alibaba/Taobao',
  'amazon.*:?dib', '&highlightedUpdateType // LinkedIn'
];

// Use a separate key so old extension versions never interpret new truncation rules.
function readRules(storage) {
  if (typeof storage.rulesV2 === 'string') return storage.rulesV2;
  if (typeof storage.rules !== 'string') return DEFAULT_PARAMS.join('\n');
  return storage.rules.split('\n').map(line => {
    const [rule, ...comment] = line.split(/(\s+\/\/.*)/);
    if (line.trimStart().startsWith('//')) return line;
    return rule.replace(/~(\s*)$/, '$1') + comment.join('');
  }).join('\n');
}

// Only build the lookup table for lists containing a domain wildcard.
let suffixes;
function hasSuffix(part) {
  // A page selection needs a synchronous answer, usually just once. Avoid
  // allocating a second ~7,000-entry index in each frame where a user copies.
  if (typeof document !== 'undefined') {
    return icannSuffixes.includes('\n' + part + '\n') ||
      icannSuffixes.startsWith(part + '\n') || icannSuffixes.endsWith('\n' + part);
  }
  if (!suffixes) {
    const data = typeof module === 'undefined' ? icannSuffixes : require('./suffixes.js');
    suffixes = new Set(data.split('\n'));
  }
  return suffixes.has(part);
}

function withoutPublicSuffix(hostname) {
  // Scan longest first. An exception keeps the first label of the suffix.
  const labels = hostname.split('.');
  for (let i = 0; i < labels.length; i++) {
    const part = labels.slice(i).join('.');
    if (hasSuffix('!' + part)) return labels.slice(0, i + 1).join('.');
    if (hasSuffix(part)) return labels.slice(0, i).join('.');
    if (i > 0 && hasSuffix('*.' + part)) return labels.slice(0, i - 1).join('.');
  }
  return '';
}

function parseRules(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    const label = line.replace(/(^|\s)\/\/.*$/, '').trim();
    if (!label) continue;
    const protect = label.startsWith('!');
    let name = protect ? label.slice(1).trim() : label;
    const colon = name.indexOf(':');
    let scope = '';
    if (colon >= 0) {
      scope = name.slice(0, colon).trim();
      name = name.slice(colon + 1).trim();
      if (!scope || !name) continue;
    } else if (protect && !/^[?#&]/.test(name) && name.includes('.')) {
      scope = name;
      name = '';
    }

    const exact = scope.startsWith('=');
    const [domain] = scope.replace(/^=/, '').toLowerCase().split('/');
    const wildcard = domain.endsWith('.*');
    const host = wildcard ? domain.slice(0, -2) : domain;
    if (host.includes('*')) continue;
    if (scope && !host) continue;
    const pathPrefix = scope.includes('/') ? scope.slice(scope.indexOf('/')) : '';
    const applies = target => {
      if (!target.path.startsWith(pathPrefix)) return false;
      if (!host) return true;
      // An unrelated domain cannot match even with a multi-label suffix.
      if (wildcard && !target.host.startsWith(host + '.') && !target.host.includes('.' + host + '.')) return false;
      const hostname = wildcard ? (target.stem ??= withoutPublicSuffix(target.host)) : target.host;
      return hostname === host || (!exact && hostname.endsWith('.' + host));
    };
    if (!name) {
      if (protect && host) rules.push({ applies, skip: true });
      continue;
    }

    const query = !name.startsWith('#');
    const hash = !/^[?&]/.test(name);
    const truncate = !protect && name.endsWith('~');
    name = name.replace(/^[?#&]/, '');
    if (truncate) name = name.slice(0, -1);
    if (!name) continue;
    const escaped = name.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('^' + escaped.replace(/\*+/g, '.*') + '$', 'i');
    rules.push({ applies, label, protect, truncate, query, hash, pattern });
  }
  return rules;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

const authPath = /(?:^|\/)(?:auth|oauth2?(?:\.0)?|oidc|openid|sso|saml2?|log[-_]?in|sign[-_]?in|authorize|authorization|authenticate|authentication|callback|password-reset|reset-password|magic-link)(?:\/|$)/i;
const authKeys = new Set([
  'access_token', 'id_token', 'refresh_token', 'redirect_uri', 'response_type',
  'code_challenge', 'code_verifier', 'samlrequest', 'samlresponse', 'oauth_token',
  'oauth_verifier', 'client_id', 'session_state', 'token', 'code'
]);

function isAuthURL(url) {
  const fragment = url.hash.slice(1);
  if (authPath.test(decode(url.pathname)) ||
      authPath.test(decode(fragment.split('?')[0].replace(/^!/, '')))) return true;
  const keys = new Set();
  for (const part of [url.search.slice(1), fragment]) {
    for (const field of part.split(/[?&]/)) {
      const key = decode(field.split('=', 1)[0]).toLowerCase();
      if (authKeys.has(key)) return true;
      keys.add(key);
    }
  }
  return keys.has('state') && (keys.has('error') || keys.has('nonce') || keys.has('scope'));
}

function cleanURL(input, rules, report) {
  if (typeof input !== 'string' || (!input.includes('?') && !input.includes('#'))) return input;
  let url;
  try { url = new URL(input); } catch { return input; }
  if (!/^https?:$/.test(url.protocol) || isAuthURL(url)) return input;
  const target = { host: url.hostname.replace(/\.$/, ''), path: url.pathname };
  const active = rules.filter(rule => rule.applies(target));
  if (active.some(rule => rule.skip)) return input;

  // Keep the original bytes, order and duplicates of retained fields.
  function cleanFields(raw, kind) {
    const kept = [];
    let tail;
    for (const field of raw.split('&')) {
      const name = decode(field.split('=', 1)[0]);
      const matches = active.filter(rule => rule[kind] && rule.pattern.test(name));
      if (matches.some(rule => rule.protect)) {
        kept.push(field);
        continue;
      }
      const match = tail || matches.find(rule => rule.truncate) || matches[0];
      if (!match) {
        kept.push(field);
        continue;
      }
      if (match.truncate) tail = match;
      if (report) report({ rule: match.label, section: kind, parameter: name });
    }
    return kept.length ? kept.join('&') : null;
  }

  const [base, hash] = input.split(/#(.*)/s);
  const [path, query] = base.split(/\?(.*)/s);
  const search = query == null ? null : cleanFields(query, 'query');
  // Leave client-side routes intact, including their nested query strings.
  const fragment = hash == null || /^[!\/]|^[^=]*[/?]/.test(hash) ? hash : cleanFields(hash, 'hash');
  return path + (search == null ? '' : '?' + search) + (fragment == null ? '' : '#' + fragment);
}

if (typeof module !== 'undefined') module.exports = { readRules, parseRules, cleanURL };
