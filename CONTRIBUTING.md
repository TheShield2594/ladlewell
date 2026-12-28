# Contributing

Bug reports, translations and pull requests are welcome. For anything larger than a fix, open an issue first, so we can agree on the shape of it before you spend your time.

Found a security problem? Don't open an issue; see [SECURITY.md](SECURITY.md).

## Getting started

You need Node 22.13 or newer.

```bash
npm ci
npm run dev
```

The data goes in `./data`; set `LADLEWELL_DATA` to keep it elsewhere.

## Before you open a pull request

CI runs all of these:

| Command | What it checks |
|---|---|
| `npm run lint` | Mistakes and layout. `npm run lint -- --fix` puts most right |
| `npm run check` | Types |
| `npm test` | Unit and route tests |
| `node scripts/i18n.mjs --check` | Every text is in all the translation catalogs |
| `npm run build` | The production build |
| `.cursor/skills/verify-ladlewell/scripts/run-journeys.sh` | The built app in a real browser. Needs Playwright; name a journey to run only that one |

It also builds the Docker image and starts it (`scripts/try-image.sh`).

## How things are done here

- **Tests** sit next to what they test, and each file makes its own database in a temporary folder. A fix comes with a test that fails without it.
- **Text people read** goes through `t('…')`, with the English text as the key. Add it to every catalog in `src/lib/i18n`; `node scripts/i18n.mjs --missing de` lists what German lacks, and `--prune` takes out what's no longer used.
- **The database** changes by adding a step to the end of `MIGRATIONS` in `src/lib/server/db.ts`. Never edit a step that has been released.
- **Looks** follow [DESIGN.md](DESIGN.md).
- **Dependencies** are few on purpose. Say in the pull request why a new one is worth it.

## Releasing

1. Raise `version` in `package.json` and `package-lock.json` (`npm version 0.3.0 --no-git-tag-version`) in a pull request, and merge it.
2. Tag that commit and push the tag: `git tag v0.3.0 && git push origin v0.3.0`.

The release workflow checks that the tag matches `package.json`, runs the tests and the journeys, publishes the image and writes the GitHub release.

## License

Ladlewell is under the [GNU AGPL, version 3](LICENSE) or later. By contributing you agree that your work is too.
