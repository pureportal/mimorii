import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import { imageAssetMaxBytes, imageAssetMimeTypes, teamRoles } from "@mimorii/contracts";
import * as z from "zod";

const TAG = "Teams";
const AREA = "teams";
const FIND = "Find teams with list_teams.";

const role = z.enum(teamRoles);
const invitableRole = z.enum(["admin", "member", "viewer"]);
const teamPath = { teamId: id.describe("Team ID. Find teams with list_teams.") };

export const team = entity({
  role: role.describe("Your role in the team."),
  logoUpdatedAt: timestamp.nullable(),
  logsEnabled: z.boolean(),
});

export const teamMember = z.object({
  id: id.describe("User ID of the member."),
  name: z.string().max(200),
  email: z.email(),
  role,
  joinedAt: timestamp,
});

export const teamInvitation = z.object({
  id,
  email: z.email(),
  role: invitableRole,
  status: z.enum(["pending", "expired"]),
  expiresAt: timestamp,
  createdAt: timestamp,
});

export const createdInvitation = teamInvitation.extend({
  token: z.string().describe("Secret for the invitation link. It is shown only once."),
});

const teamSettings = { title: title.min(2).max(80) };

export type Team = z.infer<typeof team>;
export type TeamMember = z.infer<typeof teamMember>;
export type TeamInvitation = z.infer<typeof teamInvitation>;

const teamLogo = z
  .file()
  .mime([...imageAssetMimeTypes])
  .max(imageAssetMaxBytes);

export const teamsContract = {
  list: operation({
    method: "GET",
    path: "/teams",
    operationId: "list_teams",
    summary: "List teams",
    description:
      "Lists the teams you belong to with your role in each. Most operations take a teamId from here.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["workspaces", "organizations"],
  })
    .input(z.object({ ...cursorQuery }))
    .output(page(team)),
  create: operation({
    method: "POST",
    path: "/teams",
    operationId: "create_team",
    summary: "Create a team",
    description: "Creates a team with you as its owner.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(z.object(teamSettings))
    .output(team),
  update: operation({
    method: "PATCH",
    path: "/teams/{teamId}",
    operationId: "update_team",
    summary: "Rename a team",
    description: `Renames a team. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamPath, ...teamSettings }))
    .output(team),
  remove: operation({
    method: "DELETE",
    path: "/teams/{teamId}",
    operationId: "delete_team",
    summary: "Delete a team",
    description: "Deletes a team with all its monitors, incidents, logs and settings.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object(teamPath))
    .output(z.void()),
  logo: operation({
    method: "GET",
    path: "/teams/{teamId}/logo",
    operationId: "get_team_logo",
    summary: "Get a team logo",
    description: "Reads the team's logo as PNG.",
    tag: TAG,
    area: AREA,
    mcp: "excluded",
    reason: "Binary image",
  })
    .input(z.object(teamPath))
    .output(z.file().mime(["image/png"])),
  replaceLogo: operation({
    method: "POST",
    path: "/teams/{teamId}/logo",
    operationId: "replace_team_logo",
    summary: "Replace a team logo",
    description: "Uploads a PNG, JPEG, WebP or GIF logo of up to 5 MB for the team.",
    tag: TAG,
    area: AREA,
    mcp: "excluded",
    reason: "Binary image upload",
  })
    .input(z.object({ ...teamPath, logo: teamLogo }))
    .output(z.object({ logoUpdatedAt: timestamp })),
  members: operation({
    method: "GET",
    path: "/teams/{teamId}/members",
    operationId: "list_team_members",
    summary: "List team members",
    description: `Lists a team's members with their roles. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["users", "people", "colleagues"],
  })
    .input(z.object({ ...teamPath, ...cursorQuery }))
    .output(page(teamMember)),
  updateMember: operation({
    method: "PATCH",
    path: "/teams/{teamId}/members/{memberId}",
    operationId: "update_team_member",
    summary: "Change a member's role",
    description:
      "Changes a member's role. Only owners grant or remove ownership; a team keeps at least one owner.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamPath, memberId: id, role }))
    .output(teamMember),
  removeMember: operation({
    method: "DELETE",
    path: "/teams/{teamId}/members/{memberId}",
    operationId: "remove_team_member",
    summary: "Remove a member",
    description: "Removes a member from a team, or leaves the team when memberId is your own.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ ...teamPath, memberId: id }))
    .output(z.void()),
  invitations: operation({
    method: "GET",
    path: "/teams/{teamId}/invitations",
    operationId: "list_team_invitations",
    summary: "List invitations",
    description: `Lists a team's open and expired invitations. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamPath, ...cursorQuery }))
    .output(page(teamInvitation)),
  invite: operation({
    method: "POST",
    path: "/teams/{teamId}/invitations",
    operationId: "create_team_invitation",
    summary: "Invite a person",
    description:
      "Creates an invitation for an email address and returns its secret token for the invitation link. The invitation expires after 7 days.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    confirm: true,
    successStatus: 201,
    synonyms: ["add member", "add user"],
  })
    .input(z.object({ ...teamPath, email: z.email().max(320), role: invitableRole }))
    .output(createdInvitation),
  revokeInvitation: operation({
    method: "DELETE",
    path: "/teams/{teamId}/invitations/{invitationId}",
    operationId: "delete_team_invitation",
    summary: "Revoke an invitation",
    description: "Revokes an invitation so its link stops working.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
  })
    .input(z.object({ ...teamPath, invitationId: id }))
    .output(z.void()),
  accept: operation({
    method: "POST",
    path: "/team-invitations/accept",
    operationId: "accept_team_invitation",
    summary: "Accept an invitation",
    description: "Joins the team of an invitation addressed to your email address.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: "The invited person accepts in the app",
  })
    .input(z.object({ token: z.string().min(1).max(200) }))
    .output(team),
};
