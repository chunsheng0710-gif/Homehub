# Photo decoder isolation acceptance

The CI fixture generator uses Pillow to perform real JPEG/WebP encoding and decoding on synthetic pixels, including a fictional GPS IFD. Vitest feeds these actual bytes into a simulated Images binding. This is not a real Cloudflare decoder integration test.

Before enabling uploads:
- Use a dedicated Cloudflare test account/project with IMAGES binding and nodejs_compat. Do not attach production secrets or Storage. Local Wrangler simulation can validate request wiring; remote binding behavior must be confirmed separately.
- Run the synthetic fixtures through the actual binding, verify both output dimensions and metadata with an independent decoder, and record failure behavior and resource limits.
- Test private Storage in an isolated project, including partial writes, lost confirmation responses, expired recovery claims and late writes. A late upload may still leave an orphan after recovery, so require bounded upload lifetimes and reconciliation before release.
- No deployment, remote binding invocation or paid resource creation is performed by these tests. The hardcoded upload gate remains closed.

## Release checklist

- Generate synthetic fixtures before Vitest even if lint fails; a missing fixture must fail the tests.
- Actual decoder: test both sizes, JPEG fallback, EXIF/GPS removal, malformed inputs and output size limits. Record binding/runtime version, input and output hashes, dimensions and independent metadata inspection.
- Storage: use a disposable project only after explicit authorization. Test interrupted writes, lost commit replies, stale claims, claim expiry and repeat deletion. Never delete ready records after an ambiguous confirmation.
- Recovery: do not treat an expired token as success. Verify storage object absence before releasing a slot in the real integration. Reconcile orphan objects from late writes independently of pending database rows; no scheduled recovery is enabled.
- Before opening uploads, establish a bounded upload lifetime, prevent late writes after recovery, verify direct RPC reservation abuse protections, and run a real end-to-end test. A green CI result is necessary but not sufficient.
- The hardcoded release gate stays closed. No deployment, paid resource, production database or Storage action is authorized by this checklist.
