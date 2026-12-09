# Mimorii MCP tools

Generated from `openapi/mimorii.tools.json` by `pnpm run docs:mcp`. The list shows what a client with `mcp:read` and `mcp:write` sees.

## Tools

| Tool                          | Title                         | Access             | Description                                                                                                                                                                                                    |
| ----------------------------- | ----------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `show_status_overview`        | Show status overview          | Read               | Shows a team's monitoring status as an interactive dashboard: monitor counts by state, uptime, latency, breached objectives, a status history and the active incidents.                                        |
| `show_incident`               | Show incident                 | Read               | Shows one incident as a card with its status, impact, start and acknowledgement, where the user can acknowledge it.                                                                                            |
| `show_logs`                   | Show logs                     | Read               | Shows a team's log entries in an interactive explorer where the user can change the query and page through older entries.                                                                                      |
| `add_incident_note`           | Add an internal note          | Write              | Adds an internal note to an incident, for example what was checked or changed.                                                                                                                                 |
| `add_incident_update`         | Publish an incident update    | Write              | Publishes a status update that subscribers and status pages show, and sets the incident's status.                                                                                                              |
| `create_incident`             | Open an incident              | Write              | Opens an incident for one or more resources and notifies the team.                                                                                                                                             |
| `delete_webhook_subscription` | Delete a webhook subscription | Write, destructive | Stops sending events to the subscription's URL and deletes it.                                                                                                                                                 |
| `get_availability_report`     | Get an availability report    | Read               | Reports availability, latency percentiles, recovery times and daily results for a team, a resource or a check.                                                                                                 |
| `get_incident`                | Get an incident               | Read               | Reads one incident with its affected resources, public updates and internal notes.                                                                                                                             |
| `get_incident_logs`           | Get incident logs             | Read               | Returns log volume and the most severe patterns from 15 minutes before an incident started until 15 minutes after it ended, for its log alert and its resources with a log query.                              |
| `get_resource`                | Get a resource                | Read               | Reads one resource with its health, current problems, agent and tags.                                                                                                                                          |
| `get_team_overview`           | Get a team overview           | Read               | Summarizes a team's monitoring right now: monitor counts by status, uptime over 24 hours and 30 days, open incidents, active maintenance and breached objectives, with hourly timelines for the last 24 hours. |
| `list_event_types`            | List event types              | Read               | Lists the events this app can send to a webhook subscription, with what each one means.                                                                                                                        |
| `list_objectives`             | List service objectives       | Read               | Lists a team's service level objectives with availability, p95 latency, error budget and status (met, at_risk, breached or no_data).                                                                           |
| `list_teams`                  | List teams                    | Read               | Lists the teams you belong to with your role in each.                                                                                                                                                          |
| `list_webhook_subscriptions`  | List webhook subscriptions    | Read               | Lists the webhook subscriptions of the signed-in user with their URL, event types and whether delivery is disabled.                                                                                            |
| `search_checks`               | Search checks                 | Read               | Lists a team's monitoring checks (HTTP, TCP, DNS, ping, TLS, domain, host and more) with their current status, by name.                                                                                        |
| `search_heartbeats`           | Search heartbeats             | Read               | Lists a team's heartbeat monitors (cron jobs and apps that ping Mimorii) with their status, by name.                                                                                                           |
| `search_incidents`            | Search incidents              | Read               | Lists a team's incidents, newest first.                                                                                                                                                                        |
| `search_logs`                 | Search logs                   | Read               | Finds a team's log entries matching a query in a time range, newest first unless direction is forward.                                                                                                         |
| `search_resources`            | Search resources              | Read               | Lists a team's monitored resources (hosts, devices and services) with their health, by name.                                                                                                                   |
| `search_operations`           | Search operations             | Read               | Finds operations by what you want to do, in the user's words.                                                                                                                                                  |
| `run_read_operation`          | Run a read operation          | Read               | Runs one read operation found with search_operations, with its input object.                                                                                                                                   |
| `run_write_operation`         | Run a write operation         | Write, destructive | Runs one write operation found with search_operations, with its input object.                                                                                                                                  |
| `run_script`                  | Run a read-only script        | Read               | Runs JavaScript to join, filter or aggregate many reads in one call.                                                                                                                                           |

## Views

- `ui://mimorii/status-overview`
- `ui://mimorii/incident-card`
- `ui://mimorii/log-explorer`

## Events

| Event                         | Description                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `mimorii.incident.opened`     | An incident was opened by a person or because a check, heartbeat or log alert failed. |
| `mimorii.incident.resolved`   | An incident was resolved.                                                             |
| `mimorii.log_alert.triggered` | A log alert's condition held long enough and the alert started firing.                |
| `mimorii.maintenance.ended`   | A maintenance window ended.                                                           |
| `mimorii.maintenance.started` | A maintenance window started.                                                         |
| `mimorii.monitor.down`        | A check or heartbeat started failing.                                                 |
| `mimorii.monitor.up`          | A failing check or heartbeat works again.                                             |
