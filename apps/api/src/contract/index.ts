import { generateOpenApiDocument } from "@pureportal/api";
import { applicationVersion } from "../version.js";
import { incidentsContract } from "./incidents.js";

export const TITLE = "Mimorii";

export const contract = {
  incidents: incidentsContract,
};

export function mimoriiDocument() {
  return generateOpenApiDocument(contract, {
    title: TITLE,
    version: applicationVersion,
    description: "Uptime monitoring, incidents, logs and status pages of Mimorii.",
    session: "bearer",
  });
}
