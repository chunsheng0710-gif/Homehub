# Photo safety gate

Production upload remains disabled in both the UI and server. Render Node does not provide the Cloudflare Images runtime binding used by the current server adapter. No production decoder is enabled.

Current browser preflight accepts JPEG, PNG and WebP with bounded headers, at most 150 MiB original and 40 MP, then exports metadata-free baseline JPEG up to 2560 px and 3 MiB. HEIC/RAW are not supported. 250 MP is a design target, not a supported limit. Storage uses private main and thumbnail variants, up to 30 photos per listing.

CI-only real decoder acceptance uses pinned Pillow 13.0.0, installed by CI, full pixel decoding, fresh RGB buffers, WebP output with JPEG fallback, 2560/640 geometry, metadata checks, corrupted entropy-table rejection and size limits. The Node subprocess candidate uses trusted absolute paths, no inherited application environment, one decoder process at a time, 15-second timeout, 3 MiB input/output bounds and Linux CPU/address-space limits. It is not wired into the production upload path. Render must validate the same binary and resource budget before activation. Actual iPhone Safari/HEIC, Render runtime resource limits, real storage integration and recovery must be verified before unlocking. No payment changes or production data writes.
