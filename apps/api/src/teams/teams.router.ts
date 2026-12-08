import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  decodeCursor,
  guard,
  pageOf,
  setLocation,
  type ApiContext,
} from "@pureportal/api";
import * as z from "zod";
import { teamsContract } from "../contract/teams.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamLogosService } from "./team-logos.service.js";
import { TeamsService } from "./teams.service.js";

const teamCursor = z.object({ title: z.string(), id: z.string() });
const memberCursor = z.object({ name: z.string(), id: z.string() });
const invitationCursor = z.object({ createdAt: z.string(), id: z.string() });

@Injectable()
export class TeamsRouter {
  constructor(
    private readonly teams: TeamsService,
    private readonly logos: TeamLogosService
  ) {}

  create() {
    const api = implement(teamsContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(teamsContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const teams = await this.teams.list(actorOf(context).userId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, teamCursor),
          });
          return pageOf(teams, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.teams.create(actorOf(context).userId, input);
          setLocation(context, `/api/v1/teams/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.teams.update(actorOf(context).userId, input.teamId, input)
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.teams.remove(actorOf(context).userId, input.teamId)
        ),
        logo: api.logo.handler(async ({ input, context }) => {
          const logo = await this.logos.image(actorOf(context).userId, input.teamId);
          return new File([new Uint8Array(logo.image_data)], "team.png", { type: "image/png" });
        }),
        replaceLogo: api.replaceLogo.handler(async ({ input, context }) => ({
          logoUpdatedAt: await this.teams.replaceLogo(
            actorOf(context).userId,
            input.teamId,
            Buffer.from(await input.logo.arrayBuffer())
          ),
        })),
        members: api.members.handler(async ({ input, context }) => {
          const members = await this.teams.members(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, memberCursor),
          });
          return pageOf(members, input.limit, (last) => ({ name: last.name, id: last.id }));
        }),
        updateMember: api.updateMember.handler(async ({ input, context }) =>
          this.teams.updateRole(actorOf(context).userId, input.teamId, input.memberId, input)
        ),
        removeMember: api.removeMember.handler(async ({ input, context }) =>
          this.teams.removeMember(actorOf(context).userId, input.teamId, input.memberId)
        ),
        invitations: api.invitations.handler(async ({ input, context }) => {
          const invitations = await this.teams.invitations(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, invitationCursor),
          });
          return pageOf(invitations, input.limit, (last) => ({
            createdAt: last.createdAt,
            id: last.id,
          }));
        }),
        invite: api.invite.handler(async ({ input, context }) =>
          this.teams.invite(actorOf(context).userId, input.teamId, input)
        ),
        revokeInvitation: api.revokeInvitation.handler(async ({ input, context }) =>
          this.teams.revokeInvitation(actorOf(context).userId, input.teamId, input.invitationId)
        ),
        accept: api.accept.handler(async ({ input, context }) =>
          this.teams.accept(actorOf(context).userId, input.token)
        ),
      });
  }
}
