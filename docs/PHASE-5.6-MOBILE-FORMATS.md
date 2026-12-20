# Phase 5.6 mobile format candidate
Separate branch from the deployed main; does not include or publish Phase 5.5 legal drafts.
First increment: recognize JPEG, PNG and WebP by bounded content signature when mobile picker returns empty or generic MIME; normalize image/jpg alias. Explicit conflicting MIME remains rejected. Existing pixel budget, clean JPEG gate and server locks remain unchanged. Browser tests retain all original negative cases.
HEIC/HEIF remains blocked in the actual picker. Existing isolated Python HEIF decoder is not a browser integration; do not claim compatibility. Next gate: bounded native or audited portable decoding, real iPhone and Android acceptance, memory limits, metadata removal and no original image persistence. No production uploads or deployment.

Second increment: explicit optional decoder interface with bounded input and strict clean JPEG output. Offline Playwright bridge calls the actual isolated Python decoder for HEIC and HEIF MIME labels on the same real HEIC fixture. No production endpoint, no production decoder injection, no device acceptance claim. Generic HEIF codec variants and native mobile selection remain unverified.
