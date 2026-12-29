# Profile refresh relay

A push to a connected project starts the profile's [activity workflow](../workflows/portfolio.yml) on `main`. The workflow reads fresh metadata from GitHub. Only the profile repository receives generated files, and only when their contents change.

## Deploy

Run `node test.mjs` from this directory with Node 22 or later. The tests use local keys and mocked network calls. Deploy this directory as a separate Vercel project. Store the following as sensitive production variables, never in Git or a deployment archive.

| Variable | Value |
| --- | --- |
| `APP_ID` | GitHub App client ID used as the JWT issuer |
| `INSTALLATION_ID` | Installation for the profile repository only |
| `APP_KEY_BASE64` | Base64-encoded private key in PEM format |
| `SIGNING_ROOT` | Random 32-byte key encoded as 64 hex characters |

The private app needs Actions write and the default metadata read permission on the profile repository alone. The read-only discovery credential stays in GitHub Actions. Keep application-level webhooks disabled.

## Connect and verify a project

For each owned, non-fork source repository, configure one active GitHub webhook for pushes only. Send JSON to the production HTTPS path `/api/push` with certificate verification enabled. Never connect the profile repository itself. Newly created projects require their own webhook for immediate refresh.

Derive each webhook secret as the lowercase hex HMAC-SHA256 of the UTF-8 string `repo:<numeric repository ID>`, keyed by the literal 64-character signing root. Supply secrets through a secure input stream. Rotating the root requires updating each webhook. Keep the scheduled refresh enabled during maintenance.

A signed ping returns 204. For a repository with history, use GitHub's webhook test endpoint and match the 202 response header `X-Profile-Run-Id` to a completed workflow run. A successful run can leave the profile unchanged when it is already current. Confirm the displayed time against the repository's latest push in the Istanbul time zone.

The handler checks the raw body signature before dispatch, never logs request bodies, and sends GitHub only the fixed profile branch. Duplicate suppression is local to each warm instance for five minutes. Bursts can share a refresh through workflow concurrency. If a delivery fails, check the workflow and redeliver from GitHub. The scheduled workflow also reconciles the latest state.
