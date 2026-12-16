# Mobile photo acceptance

Render version 807a02b5 deployed live on 2026-12-16 at 12:46 Asia/Taipei (deployment dep-dch1e9s0916s739kkcp0); startup log confirms the real decoder self-test. Upload remains locked.

This branch adds an isolated 390px Playwright WebKit/Chromium test of the actual browser preprocessing module. Synthetic GPS-bearing JPEG/WebP, 12 MP JPEG, orientation metadata, transparent PNG, excessive dimensions and unsupported/mismatched MIME are checked. All network requests other than the in-process fixture module and page are blocked. HEIC is still unsupported; a mislabeled JPEG tests the MIME rejection path, not genuine HEIC decoding. Linux WebKit is not physical iPhone Safari. Physical-device acceptance and authenticated upload release remain separate gates. No production permission or data changes.

FounderHQ now includes a local-only file selection check behind the existing founder access gate. The component uses the exact existing preparePhoto and structure validation functions, reports only size and dimensions, and does not upload, persist, or retain the input filename. Recheck on a real device after CI and deploy; the periodic fail-closed founder refresh can reset the temporary result. Upload remains disabled in UI and server. HEIC is not enabled.
