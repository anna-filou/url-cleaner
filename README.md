# URL Cleaner

URL Cleaner automatically removes tracking parameters when you open or copy links in Chrome and Brave.

**The default rules work right away.** Want to customize them? The instructions and examples sit right beside the editor, so there's nothing to memorize.

![URL Cleaner settings with editable rules on the left and a built-in guide on the right](screenshot.png)

## Before and after

**Share a video at the right moment.** The campaign tags disappear and the video still starts at 90 seconds.

| | YouTube |
| --- | --- |
| Before | `https://www.youtube.com/watch?v=abc&utm_source=email&t=90&utm_campaign=summer` |
| After | `https://www.youtube.com/watch?v=abc&t=90` |

**Share a search without the tracking ID.** The search term stays intact, even when it comes after the tracking parameter.

| | Amazon Japan |
| --- | --- |
| Before | `https://www.amazon.co.jp/s?crid=ABC123&k=coffee+grinder` |
| After | `https://www.amazon.co.jp/s?k=coffee+grinder` |

Both examples use the default rules. URL Cleaner also leaves recognized login and OAuth links untouched.

## Install

1. [Download the ZIP](https://github.com/anna-filou/url-cleaner/archive/refs/heads/main.zip) and unzip it, or clone this repository.
2. Open `chrome://extensions/` or `brave://extensions/` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

You're ready to go. Click the extension icon anytime to edit your rules or try the [example list](rules.txt).

[Upgrading from version 1](GUIDE.md#upgrading-from-version-1) · [Rule reference and troubleshooting](GUIDE.md)
