# Profile refresh relay

GitHub notifies this service when a repository is created or receives a push. The relay starts the profile's [activity workflow](../workflows/portfolio.yml) on `main`. The workflow reads current metadata from GitHub and publishes changed cards only. The relay never forwards repository names, source code or commit details to the workflow.

## Automatic discovery

The private **Project Events** GitHub App is installed on all current and future personal repositories. Its permissions are Contents read and Metadata read. It subscribes to `push` and `repository` events and delivers signed JSON to the production HTTPS path `/api/push`. No per-project setup is needed. The service ignores forks and the profile repository. A newly discovered private project is displayed as “Private project” unless it has a curated title. Public projects display their names and links.

A separate **Profile Refresh** GitHub App has Actions write and Metadata read on the profile repository alone. It handles dispatch. Keep its application-level webhooks disabled. The profile's GitHub Actions secret `PORTFOLIO_TOKEN` needs metadata read on all owner repositories. Renew it before expiration.

## Deployment

Run `node test.mjs` from this directory with Node 22 or later. The tests use local keys and mocked network calls. Deploy this directory as a separate Vercel project. Store the following as sensitive production variables, never in Git or a deployment archive.

| Variable | Purpose |
| --- | --- |
| `EVENTS_WEBHOOK_SECRET` | Project Events webhook signature verification only |
| `EVENTS_INSTALLATION_ID` | Project Events installation on the owner account |
| `APP_ID` | Profile Refresh client ID used as the JWT issuer |
| `INSTALLATION_ID` | Profile Refresh installation limited to the profile |
| `APP_KEY_BASE64` | Base64-encoded Profile Refresh private key in PEM format |
| `SIGNING_ROOT` | Signing root for existing direct repository hooks |
| `DIRECT_REPOSITORY_IDS` | Comma-separated numeric IDs of repositories with active direct hooks |

Keep the Project Events app's private key and client secret out of Vercel. The relay authenticates deliveries using the webhook signature, installation ID and owner ID.

## Existing hooks and verification

Previously connected repositories continue to use their dedicated push hooks. An application push for an ID in `DIRECT_REPOSITORY_IDS` is acknowledged without a second dispatch. Keep new repositories out of this list. When retiring a direct hook, remove its ID and redeploy so that application pushes take over. Existing direct hooks use a lowercase hex HMAC-SHA256 of `repo:<numeric repository ID>` keyed by the literal signing root. Rotating the root requires updating those hooks.

Signed pings and ignored deliveries return 204. Match a 202 response header `X-Profile-Run-Id` to a completed workflow run. A successful run can leave the profile unchanged when it is already current. Compare displayed dates in the Istanbul time zone.

The handler verifies raw body signatures, never logs payloads, and sends only the fixed branch to the dispatch API. Duplicate suppression for identical requests is local to each warm instance for five minutes. Bursts can share a refresh through workflow concurrency. If delivery fails, check the workflow and redeliver from GitHub. The scheduled workflow also reconciles the latest state.
