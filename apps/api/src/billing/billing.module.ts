import { Global, Module } from "@nestjs/common";
import { fileLicenceStorage, HubClient, LicenceClient } from "@pureportal/billing";
import { join, resolve } from "node:path";
import { publicBaseUrl } from "../common/public-url.js";
import { BillingRouter } from "./billing.router.js";
import { BILLING_APP, BillingService, LICENCE_CLIENT } from "./billing.service.js";

function createLicenceClient(): LicenceClient {
  const dataDirectory = resolve(process.env.MIMORII_DATA_DIR || "data");
  const hubUrl = process.env.MIMORII_BILLING_HUB_URL?.trim();
  return new LicenceClient({
    app: BILLING_APP,
    holderType: "installation",
    name: new URL(publicBaseUrl()).host,
    channel: "web",
    environment: process.env.MIMORII_BILLING_ENVIRONMENT === "test" ? "test" : "live",
    storage: fileLicenceStorage(join(dataDirectory, "pureportal-licence.json")),
    ...(hubUrl ? { hub: new HubClient({ url: hubUrl }) } : {}),
  });
}

@Global()
@Module({
  providers: [
    { provide: LICENCE_CLIENT, useFactory: createLicenceClient },
    BillingService,
    BillingRouter,
  ],
  exports: [BillingService, BillingRouter],
})
export class BillingModule {}
