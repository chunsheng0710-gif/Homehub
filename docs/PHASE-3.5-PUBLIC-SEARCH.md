# Phase 3.5 public search

Phase 3.4 stable CI baseline: 36d4a1b16abe39d371784bcfcb8750475dfeccff (69 tests, both CI jobs passed). No production changes or deployment. New public projection uses security_invoker and explicit visibility predicate, including for owners and admins. Only allowlisted listing fields are projected. No exact addresses, owner IDs, contacts or photos. Existing privacy detector is not a complete DLP system. Photo upload remains locked. Sample dataset remains for historical tests; public routes will switch to real queries in the next integration commit.

Public detail uses the same projection, UUID validation, fresh route loader and a client recheck every 30 seconds/on focus. Missing rows produce route notFound on entry; subsequent disappearance renders the missing state. No sample fallback, private contact or photo access. Responsive layout is not yet device-tested. No deployment.
