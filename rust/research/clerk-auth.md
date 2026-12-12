# Clerk desktop authentication research

## Sources

- [Clerk Account Portal](https://clerk.com/docs/guides/account-portal/overview)
- [Clerk hosted native auth](https://clerk.com/docs/android/guides/account-portal/hosted-auth)
- [Clerk OAuth and PKCE](https://clerk.com/docs/guides/configure/auth-strategies/oauth/how-clerk-implements-oauth)
- [Clerk token distinctions](https://clerk.com/docs/guides/how-clerk-works/overview)
- [Clerk authenticated requests](https://clerk.com/docs/guides/development/making-requests)
- [Clerk Rust SDK overview](https://clerk.com/docs/reference/overview)
- [clerk-rs README](https://docs.rs/crate/clerk-rs/latest/source/README.md)

## Findings

- Clerk documents hosted browser authentication with native session activation for mobile SDKs, but does not document an equivalent Windows/Rust desktop client flow.
- A custom system-browser OAuth Authorization Code + PKCE flow may be possible. OAuth access tokens are not automatically equivalent to the short-lived Clerk session token the current app/backend may expect.
- `clerk-rs` is a community Backend API/server middleware library, not a native desktop sign-in/session SDK. A Clerk secret key must not be embedded in the shipped app.
- Preserve the current backend token contract. Treat the auth implementation as blocked until a safe callback and token exchange/validation path is verified.
