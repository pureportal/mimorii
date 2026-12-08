import { appKinds } from "@mimorii/contracts";
import { operation, title } from "@pureportal/api";
import * as z from "zod";
import { resource } from "./resources.js";
import { snakeEnum, teamId } from "./shared.js";

export const createdApp = z.object({
  resource,
  enrollmentCode: z
    .string()
    .nullable()
    .describe("Heartbeat token the app uses to report. Shown only once."),
  logToken: z.string().nullable().describe("Token the app uses to send logs. Shown only once."),
});

export type CreatedApp = z.infer<typeof createdApp>;

export const appsContract = {
  create: operation({
    method: "POST",
    path: "/apps",
    operationId: "create_app",
    summary: "Connect an app",
    description:
      "Adds a Foxytail, Machdoch Cloud or Lifie installation as a resource with its health check, heartbeat, log source and log alerts. Machdoch Cloud needs logs enabled for the team; Lifie needs its address.",
    tag: "Apps",
    area: "monitoring",
    successStatus: 201,
  })
    .input(
      z.object({
        teamId,
        kind: snakeEnum(appKinds),
        title: title.max(100),
        address: z
          .string()
          .max(2048)
          .optional()
          .describe("Address of the app, such as https://lifie.example.com."),
      })
    )
    .output(createdApp),
};
