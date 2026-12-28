# Security

## Reporting a problem

Please don't open a public issue. Report it privately on GitHub: **Security → Report a vulnerability** in this repository. If that button isn't there, open an issue that says only that you'd like to report a security problem, without any details, and we'll arrange a private way.

Say which version you run, how to reproduce it and what someone could do with it. Ladlewell is made in spare time: expect a first answer within a week or so. You'll be credited in the release notes unless you'd rather not be.

## Which versions get fixes

The latest release. Fixes go into a new release, not into older ones, so keep your image up to date.

## Running it safely

- Put Ladlewell behind HTTPS if it can be reached from outside your network.
- Keep registration off unless you want it, and invite people from Settings → Household.
- If you use reverse-proxy sign-in, make sure Ladlewell can only be reached through that proxy.
- The README lists the settings that matter for security, such as `LADLEWELL_BLOCK_PRIVATE_NETWORKS`.
