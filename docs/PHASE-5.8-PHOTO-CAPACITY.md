# Phase 5.8 candidate — capacity acceptance

- Keep the application upload gate and both database reservation RPC locks unchanged.
- One shared decoder slot per Node process, one HEIF waiter, 30-second waiting deadline; JPEG preserves immediate busy rejection. Never free the active slot until the child callback finishes. Terminated HEIF work does not retry a second codec.
- On a 512 MiB cgroup require 384 MiB address-space allowance plus 16 MiB margin before admitting work. Use total cgroup memory, not Node RSS alone. Reject unavailable counters on Render. This is an admission guard, not a proof against all OOM races or multi-process workloads.
- Core CI runs real synthetic HEIF pairs with Docker memory 512 MiB, swap disabled, CPU 0.15 and no network; validates overlap, queue overflow and OOM counters. Unit tests check deadline and failure release. This is not a production load test or physical iPhone acceptance.
- No deployment, paid plan change, production credentials or migration.
