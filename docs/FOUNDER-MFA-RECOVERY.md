# Founder MFA recovery runbook (pre-launch)

- Enroll and verify two independent TOTP authenticators before founder assignment. A backup factor is added only from an AAL2 session. Keep the devices under the founder's control and do not share enrollment secrets.
- Test sign-in with each factor separately, including on iPhone. Confirm password-only sessions cannot read or mutate founder data through direct RPC or the UI.
- Lost one device: use the verified backup device. Review active sessions and contact the database owner to revoke the lost factor through supported Auth administration. Do not expose a public recovery endpoint.
- Lost all devices: suspend privileged operations. A separately authenticated database owner must independently verify identity, recover through supported provider administration, revoke affected sessions, and require fresh MFA enrollment before restoring privilege. Email alone is not sufficient. Keep an incident record without credentials.
- Never bypass AAL2, directly edit Auth factor secrets, place a service key in browser code, or assign founder privileges to an unverified account.
- Recovery drill on a disposable account is required before real founder provisioning. This runbook is a procedure, not an automated recovery implementation. No live database change is authorized by this document.
