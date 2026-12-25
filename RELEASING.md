# Releasing copy-faithful

`.github/workflows/release.yml` publishes pushed `vX.Y.Z` tags using npm trusted publishing (OIDC).

## One-time setup

1. Register trusted publisher on npm:

   ```bash
   npm trust github copy-faithful --repo ytahirkose/copy-faithful --file release.yml --env npm --allow-publish
   ```
2. GitHub → Settings → Environments → `npm`: add required reviewer.

## Each release

1. Update `CHANGELOG.md` and bump version with `npm version X.Y.Z --no-git-tag-version`.
2. Run `npm run verify` (includes Chromium browser tests, smoke, size budget, version sync, `publint`, and `attw`).
3. Push to `main`, wait for CI green, then push tag `vX.Y.Z`.
