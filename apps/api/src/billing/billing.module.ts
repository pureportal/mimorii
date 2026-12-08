import { Global, Module } from "@nestjs/common";
import { fileLicenceStorage, HubClient, LicenceClient } from "@pureportal/billing";
import { join, resolve } from "node:path";
import { AuthModule } from "../auth/auth.module.js";
import { publicBaseUrl } from "../common/public-url.js";
import { BillingController } from "./billing.controller.js";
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
  imports: [AuthModule],
  controllers: [BillingController],
  providers: [{ provide: LICENCE_CLIENT, useFactory: createLicenceClient }, BillingService],
  exports: [BillingService],
})
export class BillingModule {}
