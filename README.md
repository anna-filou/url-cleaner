# URL Cleaner

Chrome extension that automatically removes tracking parameters from URLs during navigation and when copying links.

Unlike many other URL cleaners, this one is highly customizable—just write rules with simple syntax in a text area. No navigating through multiple pages or clicking lots of buttons.

## ⚠️ THIS IS VIBE CODED ⚠️
So it might be a bit broken. But hey, it works better than the URL cleaners I’ve tried! This is my daily driver now.

## Quick start

1. Clone this repository or download and extract the ZIP.
2. Open `chrome://extensions/` in Chrome or `brave://extensions/` in Brave.
3. Enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
4. Click the URL Cleaner icon to review the defaults. You can also paste the [example rules](rules.txt) and click **Apply changes**.

After pulling an update, click **Reload** on the extension card and refresh any open tabs. If you're coming from version 1, [review the rule changes](#upgrading-from-version-1).

## Try it

With these rules, the cleaner removes campaign tags everywhere and the sharing ID on YouTube. The timestamp survives.

```text
utm_*
youtube.com:?si
```

| | URL |
| --- | --- |
| Before | `https://www.youtube.com/watch?v=abc&si=xyz&t=90&utm_source=newsletter` |
| After | `https://www.youtube.com/watch?v=abc&t=90` |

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

### Upgrading from version 1

Old rules now remove individual matches. The extension strips old single-removal suffixes when reading the original list, so `ref~` becomes `ref`. Add a new `~` only where you want truncation. Add `*` where you relied on implicit prefix matching. The old list stays in the `rules` storage key. Applying changes saves the new list separately in `rulesV2`.

## Login protection and debugging

Navigation and clipboard cleaning share the same checks. The cleaner skips recognized login paths and OAuth or SAML fields in the query or fragment. This is a heuristic. A non-login URL with a field like `code` or `token` also bypasses cleaning, and a custom login flow may need a domain exception.

To inspect removals, enable logging in options and apply changes. Open the browser's extensions page, enable developer mode and inspect URL Cleaner's service worker console. Reproduce the issue. Each removal shows the source, rule, section and field name. The cleaner omits URLs and field values. Logging is off by default.

## Development

Run `node --test` from the repository root to test the rule engine and service worker.

The extension uses the ICANN section of the [Public Suffix List](https://publicsuffix.org/list/) offline. Private hosting suffixes are excluded. To update the bundled snapshot, download [public_suffix_list.dat](https://publicsuffix.org/list/public_suffix_list.dat) and run `node scripts/update-suffixes.cjs /path/to/public_suffix_list.dat`.
