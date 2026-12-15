# Photo decoder isolation acceptance

The CI fixture generator uses Pillow to perform real JPEG/WebP encoding and decoding on synthetic pixels, including a fictional GPS IFD. Vitest feeds these actual bytes into a simulated Images binding. This is not a real Cloudflare decoder integration test.

Before enabling uploads:
- Use a dedicated Cloudflare test account/project with IMAGES binding and nodejs_compat. Do not attach production secrets or Storage. Local Wrangler simulation can validate request wiring; remote binding behavior must be confirmed separately.
- Run the synthetic fixtures through the actual binding, verify both output dimensions and metadata with an independent decoder, and record failure behavior and resource limits.
- Test private Storage in an isolated project, including partial writes, lost confirmation responses, expired recovery claims and late writes. A late upload may still leave an orphan after recovery, so require bounded upload lifetimes and reconciliation before release.
- No deployment, remote binding invocation or paid resource creation is performed by these tests. The hardcoded upload gate remains closed.
