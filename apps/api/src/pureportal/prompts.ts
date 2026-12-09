import type { Actor } from "@pureportal/api";
import type { PromptDefinition } from "@pureportal/server";
import type { DatabaseService } from "../database/database.service.js";

function containing(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function userMessage(text: string) {
  return [{ role: "user" as const, content: { type: "text" as const, text } }];
}

export function mimoriiPrompts(database: DatabaseService): PromptDefinition[] {
  const teamNames = async (value: string, actor: Actor) =>
    (
      await database.all<{ name: string }>(
        `SELECT t.name FROM teams t
         JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = ?
         WHERE t.name ILIKE ?
         ORDER BY t.name LIMIT 100`,
        actor.userId,
        containing(value)
      )
    ).map((team) => team.name);

  const openIncidents = async (value: string, actor: Actor) =>
    (
      await database.all<{ title: string }>(
        `SELECT i.title FROM incidents i
         JOIN team_members tm ON tm.team_id = i.team_id AND tm.user_id = ?
         WHERE i.status != 'resolved' AND i.title ILIKE ?
         ORDER BY i.started_at DESC LIMIT 100`,
        actor.userId,
        containing(value)
      )
    ).map((incident) => incident.title);

  const team = {
    name: "team",
    description: "Team name",
    required: true,
    complete: teamNames,
  };

  return [
    {
      name: "triage_incident",
      title: "Triage an incident",
      description:
        "Finds the likely cause of an open incident from its checks, logs and affected resources.",
      arguments: [
        {
          name: "incident",
          description: "Incident title",
          required: true,
          complete: openIncidents,
        },
      ],
      messages: async (args) =>
        userMessage(
          `Triage the Mimorii incident "${args.incident}". Find it with search_incidents, read it with get_incident and its log lines with get_incident_logs, and look at the affected resources with get_resource. Tell me the likely cause, what is affected and what to do next. Then record your findings with add_incident_note.`
        ),
    },
    {
      name: "report_availability",
      title: "Report availability",
      description: "Summarizes a team's availability and service objectives for the last 7 days.",
      arguments: [team],
      messages: async (args) =>
        userMessage(
          `Report the availability of the Mimorii team "${args.team}" for the last 7 days. Find the team with list_teams, then use get_availability_report and list_objectives. List the resources below 99.9%, every objective at risk and the incidents behind them.`
        ),
    },
    {
      name: "review_failing_monitors",
      title: "Review failing monitors",
      description: "Lists a team's failing checks and heartbeats and which ones need an incident.",
      arguments: [team],
      messages: async (args) =>
        userMessage(
          `Review the failing monitors of the Mimorii team "${args.team}". Find the team with list_teams, then list failing checks with search_checks and late heartbeats with search_heartbeats. Group them by resource, say which already have an open incident from search_incidents, and suggest which need one. Do not change anything.`
        ),
    },
  ];
}
