# URL Cleaner reference

## Rules

Enter one rule per line. The extension saves rules in browser sync storage. A space followed by `//` starts a comment.

| Rule | Effect |
| --- | --- |
| `ref` | Remove each field named ref in the query and fragment, ignoring case. |
| `ref~` | Remove ref and later fields in the same section. Explicit protections still win. |
| `utm_*` | Remove names beginning with utm_. Other names match exactly unless you use a wildcard. |
| `?si` or `&si` | Remove si anywhere in the query. Both leave site_id alone. |
| `#fromView` | Remove fromView in the fragment. Client-side routes such as `#/projects?ref=a` are left intact. |
| `youtube.com:?si` | Apply a query rule only on youtube.com and its subdomains. |
| `!ref` or `!youtu.be:?si` | Protect a field globally or on a domain. |
| `!netlify.com` | Skip netlify.com and all subdomains. |
| `!=netlify.com` | Skip only netlify.com. Even www.netlify.com remains eligible. |
| `!amazon.de/checkout/` | Skip paths starting with /checkout/ on amazon.de and its subdomains. |

The exact-host marker also works on scoped rules such as `=example.com:?ref`. When several removal rules match one field, truncation takes precedence. Protections override both forms of removal.

### Wildcard domains

End a domain with `.*` to match a recognized domain ending, including multi-part endings like `co.jp`. Subdomains are included by default. For example, `amazon.*` matches `amazon.de` and `www.amazon.co.jp`. It leaves `notamazon.de` and `amazon.example.com` alone. Wildcards elsewhere in a hostname are unsupported.

| Example | Effect |
| --- | --- |
| `amazon.*:?pd_rd_*` | Remove query names starting with pd_rd_ across Amazon domains. |
| `=ebay.*:?_trksid` | Apply only to root hosts like ebay.de, excluding www.ebay.de. |
| `!amazon.*/checkout/` | Skip checkout paths across matching domains. |
| `!ebay.*:?_skw` | Protect the _skw query field across matching domains. |
| `!example.*` | Skip matching domains and their subdomains entirely. |

Matching uses domain names only. It cannot verify who owns each domain. Use explicit hosts to limit a rule to specific sites. See the [paste-ready example rules](rules.txt).

## Upgrading from version 1

Old rules now remove individual matches. The extension strips old single-removal suffixes when reading the original list, so `ref~` becomes `ref`. Add a new `~` only where you want truncation. Add `*` where you relied on implicit prefix matching. The old list stays in the `rules` storage key. Applying changes saves the new list separately in `rulesV2`.

## Login protection and debugging

Navigation and clipboard cleaning share the same checks. The cleaner skips recognized login paths and OAuth or SAML fields in the query or fragment. This is a heuristic. A non-login URL with a field like `code` or `token` also bypasses cleaning, and a custom login flow may need a domain exception.

To inspect removals, enable logging in options and apply changes. Open the browser's extensions page, enable developer mode and inspect URL Cleaner's service worker console. Reproduce the issue. Each removal shows the source, rule, section and field name. The cleaner omits URLs and field values. Logging is off by default.

## Clipboard and site access

URL Cleaner uses `webNavigation` to check top-level links and redirects, and `storage` to save your rules and logging preference. Navigating a tab with [tabs.update](https://developer.chrome.com/docs/extensions/reference/api/tabs) does not require the separate `tabs` permission.

**Copy clean link** appears when you right-click an HTTP or HTTPS link in browsers that support [clipboard writes from extension service workers](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Interact_with_the_clipboard) (Chromium 157+). The `contextMenus` permission adds the command. The `clipboardWrite` permission lets the worker copy the destination after applying your rules and exceptions. It copies the original URL if nothing matches. This command works independently of automatic copying.

Automatic copy support uses browser-declared scripts on HTTP and HTTPS pages, including embedded frames with their own copy buttons. Local files are covered only if you enable file access. The browser may still show a broad site-access warning. Browser UI such as the address bar is outside the page.

- When you copy a selection, the extension checks the selected text locally. If cleaning changes it, the selection is copied as plain text. The extension respects copy events already handled by the site.
- For a site's own copy button, the extension checks outgoing plain text and sends only candidate links to its local service worker. Other clipboard formats, such as HTML and images, pass through unchanged. A rich-text editor may use the original HTML when pasting.
- The extension never reads the system clipboard. Automatic copying uses the page's existing write permissions. Link cleaning runs locally. The browser can sync settings across devices.

## Development

Run `node --test` from the repository root to test the rule engine and service worker.

The extension uses the ICANN section of the [Public Suffix List](https://publicsuffix.org/list/) offline. Private hosting suffixes are excluded. To update the bundled snapshot, download [public_suffix_list.dat](https://publicsuffix.org/list/public_suffix_list.dat) and run `node scripts/update-suffixes.cjs /path/to/public_suffix_list.dat`.
