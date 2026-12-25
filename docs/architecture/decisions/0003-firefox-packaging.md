# 0003: Firefox packaging and download compatibility

## Status

Accepted for implementation on 2026-12-25; manual Firefox desktop acceptance remains pending.

## Context

The extension targets addons.mozilla.org (AMO) in addition to Chromium browsers. Firefox Manifest V3 signing requires `browser_specific_settings.gecko.id`. New extensions submitted to AMO since 2025-11-03 must also declare `browser_specific_settings.gecko.data_collection_permissions`. Omitting `gecko_android` keeps the extension available only on desktop Firefox.

A live Firefox 162.0 check found that `browser.downloads.download` rejects `data:` URLs with `Access denied for URL data:...`, while Chromium accepts the PNG data URL produced by the screenshot feature. WXT builds Firefox with a background page (`background.scripts`) rather than a service worker.

## Decision

- Build and package Firefox with WXT through `npm run build:firefox` (`wxt build -b firefox`) and `npm run zip:firefox` (`wxt zip -b firefox`).
- Add `browser_specific_settings.gecko` only to the Firefox manifest through WXT's manifest function: ID `open-youtube-tools@ivohtanev.github.io`, `strict_min_version` `140.0` and `data_collection_permissions: { required: ["none"] }`.
- Omit `gecko_android` to keep distribution desktop-only. Do not claim Android support without mobile validation.
- In Firefox, convert the validated screenshot data URL to a blob in the background page, call `browser.downloads.download` with the blob URL and `saveAs: true`, wait for the download to reach `complete`, then revoke the blob URL. Treat `interrupted` or a missing download as an error. Keep the Chromium path on the direct data URL.
- Ship both `.output/open-youtube-tools-<version>-firefox.zip` and `.output/open-youtube-tools-<version>-sources.zip` for AMO review.

## Alternatives

- Keep Chromium-only: rejected because publishing to AMO is a goal.
- Maintain a separate Firefox manifest file: rejected because WXT's manifest function and browser flag keep one source of truth.
- Add `webextension-polyfill`: unnecessary because WXT emits a `browser`/`chrome` fallback and Firefox provides the native promise-based `browser` namespace.
- Lower the minimum to Firefox 128: rejected because `data_collection_permissions` requires newer releases and lint reports a version mismatch.
- Declare `gecko_android: {}`: rejected because it would list an untested mobile target.

## Consequences

Firefox support requires desktop Firefox 140 or later and excludes Android by design. The Firefox bundle contains the blob download path; Chromium builds tree-shake it out. The extension ID becomes permanent when the first version is published on AMO, so it must be final before submission. `web-ext lint` still reports one benign Android compatibility warning because `data_collection_permissions` is checked against Android's version tables despite the desktop-only listing, plus six pre-existing static `innerHTML` warnings. Native Save As behavior and audible equalizer output still require manual desktop verification.
