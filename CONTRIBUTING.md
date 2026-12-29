# Contributing to NetEarth

Start from the latest main branch. Keep each change focused and include a regression test when fixing a bug. See the [README](README.md) for platform dependencies and [SECURITY.md](SECURITY.md) for private reporting.

## Desktop

Use Blood 0.0.23 and run these checks from the repository root.

```sh
blood check app winnet/probe
blood test core geo globe tcpdiag winnet app
blood build app.main -o netearth
```

Use netearth.exe as the output name on Windows. Keep the vendored packages and their license together. Use synthetic fixtures for network tests. Avoid committing machine-specific logs, location databases and captured traffic.

## Website

The static files live in site/ and the download endpoint lives in functions/. Use Node.js 24 or newer.

```sh
node --check site/main.js
node --test tools/ci/pages.test.mjs
npx --yes wrangler@4.135.0 pages functions build --outdir .wrangler/pages
python -m http.server 8000 --directory site
```

The static preview serves the landing page only. The tests use a simulated R2 bucket. Check desktop and mobile navigation, keyboard controls and reduced motion.

## Maintainers

CI checks the app, website and Git history. Configure the repository variable CLOUDFLARE_ACCOUNT_ID and the Actions secret CLOUDFLARE_API_TOKEN with access to the NetEarth Pages project and release bucket. Set CLOUDFLARE_DEPLOY to true only when both are ready. Leave it unset for manual deployments.

Push a new stable version tag such as v0.5.1 to publish a GitHub release. With deployment enabled, main publishes Pages and stable tags sync the verified GitHub ZIP to R2. The bucket must already contain a valid current.json. The manifest retains the previous object key for rollback. Keep existing release tags in place.
