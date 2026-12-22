# MCP server

Mimorii serves MCP over Streamable HTTP at `/mcp` on its public origin:

```text
https://mimorii.example/mcp
```

The endpoint, OAuth and access tokens come from `pureportal-kit`. See [MCP tools](mcp-tools.md) for the generated tool list, views and events, and [MCP client compatibility](mcp-client-compatibility.md) for individual clients.

## Connect any MCP client

1. Add a remote MCP server with the URL above.
2. Sign in to Mimorii when the client opens the browser, and approve the access it asks for.

Clients without a browser flow, such as scripts and CI jobs, use a personal access token from Settings → Access tokens and send it as `Authorization: Bearer <token>`.

Claude Code:

```shell
claude mcp add --transport http mimorii https://mimorii.example/mcp
```

Settings → Connect an agent shows the URL and opens supported hosts with Mimorii filled in. Settings → Connected apps lists every app and token with access, and revokes them.

## Local network

Global administrators can turn on Platform administration → Settings → Local network. Mimorii then announces its `/mcp` endpoint over mDNS as `_pureportal-mcp._tcp`, and agents on the same network, such as Machdoch, list it without setup. It is off by default. In Docker, the announcement only reaches the network with `network_mode: host`.

## Scopes

| Scope         | Allows                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp:read`    | Reading monitors, incidents, reports and logs. Always granted.                                                                                                 |
| `mcp:write`   | Creating and changing data.                                                                                                                                    |
| `mcp:execute` | Reaching people outside your team: incidents and their public updates, status pages, dashboards, notification channels, invitations and webhook subscriptions. |

Clients ask for `mcp:read` and `mcp:write`. The first call that needs `mcp:execute` asks you to approve it separately. Scopes never widen your team role; every call still checks your role in the team it touches.

## Tools

Clients see task tools for the common jobs and the catalog tools `search_operations`, `run_read_operation`, `run_write_operation` and `run_script`, which reach every other operation of the API. Deleting your account, changing your password or two-factor settings, managing tokens and platform administration stay in the app.

## Prompts

| Prompt                    | Arguments  | Does                                                                 |
| ------------------------- | ---------- | -------------------------------------------------------------------- |
| `triage_incident`         | `incident` | Finds the likely cause of an open incident and records it as a note. |
| `report_availability`     | `team`     | Summarizes availability and service objectives for the last 7 days.  |
| `review_failing_monitors` | `team`     | Lists failing checks and heartbeats and which ones need an incident. |

Clients complete `incident` from your open incidents and `team` from your teams.

## Views

| Tool                   | View                           | Mode       | Lets you                                       |
| ---------------------- | ------------------------------ | ---------- | ---------------------------------------------- |
| `show_status_overview` | `ui://mimorii/status-overview` | Fullscreen | Refresh the team's state and open an incident. |
| `show_incident`        | `ui://mimorii/incident-card`   | Inline     | Acknowledge the incident or open it.           |
| `show_logs`            | `ui://mimorii/log-explorer`    | Fullscreen | Change the query and load older entries.       |

Views call tools through the host, so they never hold a token. Clients without MCP Apps get the same data as text.

## Resources and events

Incidents, resources, checks, heartbeats, maintenance windows, dashboards and agents are resources at `mimorii://<type>/{id}`. Their links open the matching page at `/open/<type>/<id>`.

Webhook subscriptions receive the events listed in [MCP tools](mcp-tools.md#events) as Standard Webhooks; see [Notifications](notifications.md).

## Deployment

```text
PUBLIC_ORIGIN=https://mimorii.example
```

Production requires HTTPS; HTTP is accepted only for loopback deployments. Set `MIMORII_MCP_ALLOWED_HOSTS` only when a trusted proxy sends a different `Host` value.

| Route                                                                  | Purpose                       |
| ---------------------------------------------------------------------- | ----------------------------- |
| `/mcp`                                                                 | MCP endpoint                  |
| `/.well-known/oauth-protected-resource/mcp`                            | Protected resource metadata   |
| `/.well-known/oauth-authorization-server`                              | Authorization server metadata |
| `/oauth/authorize`, `/oauth/token`, `/oauth/register`, `/oauth/revoke` | OAuth endpoints               |
| `/oauth/consent`                                                       | Consent page                  |
