import { download, id, operation, timestamp } from "@pureportal/api";
import * as z from "zod";
import { team } from "./teams.js";

const TAG = "Account";
const AREA = "account";
const SESSION_REASON = "Only the signed-in person manages their own account in the Mimorii app";

const personName = z.string().min(2).max(100);

export const user = z.object({
  id,
  email: z.email().nullable(),
  name: z.string(),
  isGlobalAdmin: z.boolean(),
  acknowledgedTourIds: z.array(z.string()),
  createdAt: timestamp,
});

const me = z.object({ user, teams: z.array(team) });

export type User = z.infer<typeof user>;

const sessionAccess = { access: "session", mcp: "excluded", reason: SESSION_REASON } as const;

export const accountContract = {
  me: operation({
    method: "GET",
    path: "/me",
    operationId: "get_me",
    summary: "Get your account",
    description: "Returns your profile and the teams you belong to with your role in each.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({}))
    .output(me),
  updateProfile: operation({
    method: "PATCH",
    path: "/me",
    operationId: "update_profile",
    summary: "Update your profile",
    description: "Changes your display name.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ name: personName }))
    .output(user),
  exportPersonalData: operation({
    method: "GET",
    path: "/personal-data-exports",
    operationId: "export_personal_data",
    summary: "Download your personal data",
    description: "Downloads everything Mimorii stores about you as a JSON file.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
    download: ["application/json"],
  })
    .input(z.object({}))
    .output(download),
  acknowledgeTour: operation({
    method: "POST",
    path: "/tour-acknowledgements",
    operationId: "acknowledge_tour",
    summary: "Mark a tour as seen",
    description: "Records that you finished or skipped a product tour.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
  })
    .input(
      z.object({
        tourId: z
          .string()
          .min(1)
          .max(100)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      })
    )
    .output(user),
};
