# Two-step sign-in

People who sign in with a password (local or LDAP) can also require a code from an authenticator app (TOTP, RFC 6238). Ten one-time recovery codes cover a lost phone; admins can turn it off for someone in Household.

## Sub-features

- Settings → You → Two-step sign-in: Set up (QR code, key by hand), confirm with a code, recovery codes shown once.
- Sign-in: password, then a Code step (`ladlewell_2fa` cookie, 10 minutes, 5 tries); app codes work once; recovery codes are used up.
- New recovery codes / Turn off: each needs a code.
- Settings → Household: "2-step" chip, **Turn off 2-step** for others.
- A password reset still asks for the code.

## How to get to it (user POV)

Settings → You → Set up two-step sign-in. Then sign out and sign in.

## Driving it with Playwright (drive.mjs)

Read the key from `code.key` and compute the code in the journey (RFC 6238, SHA-1, 30 s, 6 digits). Sign out with `fetch('/logout', { method: 'POST' })` from the page.

## Gotchas

- The code that turned it on can't be reused: wait for the next 30-second step before signing in with an app code (the journey waits up to 30 s).
- Wrong codes count toward the account lockout (5 by default), so keep them to one or two per run.
