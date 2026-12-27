# URL Cleaner

URL Cleaner automatically removes tracking parameters when you open or copy links in Chrome and Brave.

On Chromium 157 and later, right-click a web link and choose **Copy clean link** to copy it without opening it. The browser’s own **Copy link address** command stays unchanged.

![URL Cleaner settings with editable rules on the left and a built-in guide on the right](screenshot.png)

## Install in Chrome or Chromium-based browsers

1. [Download the ZIP](https://github.com/anna-filou/url-cleaner/archive/refs/heads/main.zip) and unzip it somewhere you can keep the folder.
2. Enter `chrome://extensions/` in Chrome’s address bar or `brave://extensions/` in Brave’s.
3. Turn on **Developer mode**, click **Load unpacked**, and select the extracted `url-cleaner-main` folder containing `manifest.json`.

**The default rules work right away.** Click the extension icon to customize them or try the [example rules](rules.txt). Instructions sit right beside the editor, so there's nothing to memorize.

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

[Upgrading from version 1](GUIDE.md#upgrading-from-version-1) · [Rule reference and troubleshooting](GUIDE.md)
