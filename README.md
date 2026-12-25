# Mimorii

[![CI](https://github.com/pureportal/mimorii/actions/workflows/ci.yml/badge.svg)](https://github.com/pureportal/mimorii/actions/workflows/ci.yml)
[![Release](https://github.com/pureportal/mimorii/actions/workflows/release.yml/badge.svg)](https://github.com/pureportal/mimorii/actions/workflows/release.yml)

![Mimorii monitoring websites, services, and servers](apps/client/public/art/mimorii-hero.png)

Mimorii is a self-hosted home for uptime, server health, incidents, and reliability. It watches public services directly and uses outbound-only agents for private networks, so you can see what is healthy without opening inbound access to your servers.

## What Mimorii watches

- Websites and APIs, including response status, timing, content assertions, and TLS certificate expiry
- TCP ports, DNS records, TLS certificates on any port, SMTP servers, gRPC health endpoints, NTP servers, and domain registration expiry
- CPU, memory, load, disks, and discovered server technologies
- Scheduled jobs and backups through heartbeat URLs
- Website traffic: page loads counted on the server without consent, and visitors, Core Web Vitals, JavaScript errors, custom events, click heatmaps, and scroll depth after consent
- Foxytail, Machdoch, and Lifie as ready-made apps that set up their health check, heartbeat, log source, and log alerts in one step
- Services inside private networks through Linux and Windows agents
- Android device availability, battery, memory, storage, connectivity, power, and thermal state
- Application logs sent as JSON, NDJSON, plain text, Loki push requests, or OpenTelemetry (JSON or protobuf) from Alloy, Promtail, Fluent Bit, Vector, the OpenTelemetry Collector, or plain HTTP, for teams where a global administrator enabled logs

## From signal to response

Mimorii keeps check history and turns failures into an operational timeline. You can:

- acknowledge, investigate, and update incidents in one place, see who is handling each one, with the log volume and top error patterns of linked resources around each incident
- search, filter, group into patterns, and live-tail logs with autocomplete and team-shared saved searches, and open incidents when a log pattern appears or stops appearing
- ask an AI assistant connected through MCP to search logs, summarize patterns, and create log alert rules
- schedule recurring maintenance and suppress planned alerts
- route notifications by event, resource, severity, or team
- notify people by email, browser push, Android push, or webhook; Slack, Discord, Microsoft Teams, Google Chat, and ntfy addresses receive native messages, every other address a signed JSON event
- review delivery attempts and retry failures
- export resources, checks, check results, daily availability, incidents, and the audit log as CSV, JSON, or NDJSON
- measure availability, latency, service goals, and error budgets
- share read-only dashboards and public status pages
- download your personal data or delete your account under **Account → Your data**
- invite teammates with roles and keep an audit trail of important changes

## A typical workflow

1. Create a workspace.
2. Add a website, service, server, or scheduled job as a resource.
3. Add checks or a heartbeat and wait for the first result.
4. Create a notification channel, send a test, and choose which events it receives.
5. Review incidents and history from the resource page.
6. Publish a dashboard or status page when other people need visibility.

The built-in guide walks through each of these tasks from inside Mimorii.

## Start with Docker

You need Docker with Docker Compose.

Copy the example settings file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Open `.env` and replace these two values before starting:

- `POSTGRES_PASSWORD` with letters and digits only
- `MIMORII_JWT_SECRET` with at least 32 random characters

Then start Mimorii:

```bash
docker compose up --build -d
```

Open the setup link from the log, create the owner account and choose how people sign in:

```bash
docker compose logs mimorii | grep "/setup#token="
```

If you lose access to an account, print a one-time sign-in link for it:

```bash
docker compose exec mimorii node dist/identity/recover-account.js you@example.com
```

To see the current state or follow startup logs:

```bash
docker compose ps
docker compose logs -f mimorii
```

To stop Mimorii without deleting its data:

```bash
docker compose down
```

Mimorii requires PostgreSQL 18. PostgreSQL data stays in a Docker volume. Back it up regularly, and do not use `docker compose down -v` unless you intend to delete it.

## Install an agent

### Windows

1. In Mimorii, create an agent and copy its enrollment key.
2. Download the [Windows x64 installer](https://github.com/pureportal/mimorii/releases/latest/download/mimorii-agent-windows-x64.msi).
3. Open the downloaded MSI and finish the installation.
4. Open **Mimorii Agent** from the Start menu.
5. Enter your Mimorii server URL and enrollment key, then select **Activate**.

### Linux

These commands install the agent on Ubuntu or Debian x64. Open a terminal and run:

```bash
sudo apt-get update
sudo apt-get install --yes curl
curl --fail --location https://github.com/pureportal/mimorii/releases/latest/download/mimorii-agent-ubuntu-debian-x64.tar.gz --output mimorii-agent.tar.gz
tar --extract --gzip --file mimorii-agent.tar.gz
sudo install --mode 0755 mimorii-agent-desktop /usr/local/bin/mimorii-agent-desktop
rm mimorii-agent.tar.gz mimorii-agent-desktop
```

In Mimorii, create an agent and copy its enrollment key. Replace the server URL and key below, then run:

```bash
mimorii-agent-desktop enroll --server https://YOUR-MIMORII-SERVER/api --key YOUR_ENROLLMENT_KEY
mimorii-agent-desktop doctor
```

Enrollment installs, enables, and immediately starts the agent's user service. It may request `sudo` once to keep the service running across logouts and reboots. When enrollment runs as root or via `sudo`, it uses root's configuration and user service. No Mimorii server restart is required.

The agent allows all network targets by default. On Windows, use **Network access** in the Mimorii Agent application to add optional IP, hostname, protocol, or port restrictions. On Linux, open the keyboard-driven configuration menu:

```bash
mimorii-agent-desktop config
```

Verify the service and inspect its logs with:

```bash
systemctl --user is-enabled mimorii-agent-desktop.service
systemctl --user is-active mimorii-agent-desktop.service
loginctl show-user "$USER" --property=Linger --value
mimorii-agent-desktop logs --lines 50
```

The first two commands should print `enabled` and `active`; the linger setting should be `yes`. If enrollment completed but service setup failed, fix the reported issue and run `mimorii-agent-desktop service install`.

### Everyday agent commands

| Command                                     | Shows                                                                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `mimorii-agent-desktop status`              | Service state, server, last contact and upload, queued snapshots, the latest checks, and the current error. Add `--watch` to keep it updating. |
| `mimorii-agent-desktop doctor`              | A checklist of enrollment, encryption, server, service, activity, and errors, with the next step for each problem.                             |
| `mimorii-agent-desktop activity`            | The checks this agent ran recently, with their targets and results.                                                                            |
| `mimorii-agent-desktop logs --follow`       | New log entries as they are written.                                                                                                           |
| `mimorii-agent-desktop completions <shell>` | Tab completion for bash, zsh, fish, elvish, or PowerShell.                                                                                     |

`status`, `doctor`, and `activity` accept `--json` for scripts. To enable tab completion in PowerShell, add `mimorii-agent-desktop completions powershell | Out-String | Invoke-Expression` to your profile.

On Windows, the Mimorii Agent application shows the same overview, activity, network access, diagnostics, and logs. While the server is unreachable, the agent keeps up to 2,880 snapshots locally, dropping the oldest first, and uploads them in batches after it reconnects.

### Update the desktop agent

On Windows or Linux, check the latest stable GitHub release:

```bash
mimorii-agent-desktop update --check
```

Install it with:

```bash
mimorii-agent-desktop update
```

The Windows controls also show an install button when an update is available. On Linux, the
updater requests `sudo` only when the installed executable needs elevated write access.

### Android

Android 7.0 or newer is required.

1. Download and install the [Mimorii Client](https://github.com/pureportal/mimorii/releases/latest/download/mimorii-client-android.apk).
2. If Android blocks the APK, allow your browser or file manager to install unknown apps, then try again.
3. Open the Client and sign in to your Mimorii server.

To monitor the Android device itself, also install the [Mimorii Agent](https://github.com/pureportal/mimorii/releases/latest/download/mimorii-agent-android.apk). Add an Android device agent in the Client, copy its enrollment code, and paste the code into the Agent.

The desktop agent reports host health and runs HTTP, TCP, and DNS checks. It cannot execute remote commands. Android reports device status but does not run active monitoring checks. See [Android applications](docs/android-apps.md) for Android permissions and platform limits.

For a checks-only probe, Mimorii also provides a [Docker check runner](docs/agent-docker.md). Deployment requirements are in [Monitoring checks](docs/monitoring-checks.md).

## Track website traffic

Open **Insights → Traffic**, choose the website resource, and paste the snippet from the **Setup** tab into the site:

```html
<script
  defer
  src="https://mimorii.example.com/api/traffic/script.js"
  data-site="<site key>"
  data-consent="ask"
  data-name="Example"
  data-privacy="/privacy"
></script>
```

The script asks for consent in a small notice and sends nothing before. The web server can also report every page load without personal data. See [Website traffic](docs/website-traffic.md) for both, events, heatmaps, and what is stored.

## Connect an app

Choose **Add resource → App** and pick Foxytail, Machdoch, or Lifie. Mimorii creates the resource with the right health check, heartbeat, log source, and log alerts and shows the values to paste into the app. New app types are added as one entry in `packages/contracts/src/apps.ts`.

| App      | Health check                     | Telemetry                                                                                                                                                                                        |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foxytail | `/health/ready`                  | Heartbeat with database, Redis, library, scan, and transcode metrics (Foxytail → Settings → Monitoring)                                                                                          |
| Machdoch | `/healthz` of Machdoch Cloud     | Cloud and desktop app activity as logs labeled `service="machdoch-cloud"`; alerts open incidents when a desktop app disconnects or Machdoch reports errors (Machdoch Cloud → Settings → Mimorii) |
| Lifie    | `/health`, `status` must be `ok` | —                                                                                                                                                                                                |

## Monitor a scheduled job

Create a heartbeat for the job, then call the generated success URL when the work finishes:

```bash
curl -X POST https://mimorii.example.com/api/heartbeats/<token>
```

Mimorii also provides start and failure URLs for long-running jobs. A missed schedule or runtime deadline opens an incident automatically.

## Run Mimorii safely

- Put Mimorii behind HTTPS before exposing it to the internet or enrolling remote agents. Passkeys and PurePortal sign-in need HTTPS (passkeys also work on `localhost`). Email sign-in, account recovery by email and email alerts need an SMTP server, set under Platform → Settings.
- Mimorii trusts a reverse proxy in a private network, so sign-in limits apply per visitor. If your proxy has a public address, set `MIMORII_TRUST_PROXY` to that address or to the number of proxy hops.
- If people outside your household use your server, enter your operator details under Platform → Settings. Mimorii then shows your imprint, terms and privacy policy. Nobody can register before that.
- Direct checks and webhooks cannot reach private or reserved addresses unless `MIMORII_ALLOW_PRIVATE_DIRECT_TARGETS=true`. Enable it only when everyone who can manage a team is trusted on your network.
- Keep `.env`, database backups, agent keys, API tokens, and notification credentials private.
- Back up PostgreSQL and test that the backup can be restored.
- Keep the default single Mimorii application instance unless you provide external scheduler coordination.
- Review the privacy, email, analytics, and retention settings before opening a public deployment.

For optional analytics, retention, and advanced monitoring settings, use the values documented in [`.env.example`](.env.example). Browser and Android delivery setup is documented in [Notifications](docs/notifications.md).

## Help

If something is not working, include the output of `docker compose ps` and the relevant log lines when opening a [GitHub issue](https://github.com/pureportal/mimorii/issues). Do not include secrets or enrollment keys.

## Licence

Mimorii is licensed under the [Fair Core License, Version 1.0, ALv2 Future License](LICENSE.md). Each release becomes available under the Apache License 2.0 two years after it is published. Paid features need a plan from PurePortal.
