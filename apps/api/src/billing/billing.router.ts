import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { guard, setLocation, type ApiContext } from "@pureportal/api";
import { billingContract } from "../contract/billing.js";
import { DatabaseService } from "../database/database.service.js";
import { globalAdminOnly } from "../pureportal/global-admin.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { BillingService } from "./billing.service.js";

@Injectable()
export class BillingRouter {
  constructor(
    private readonly billing: BillingService,
    private readonly database: DatabaseService
  ) {}

  create() {
    const api = implement(billingContract).$context<ApiContext>().use(guard).use(httpErrors);
    const admin = api.use(globalAdminOnly(this.database));
    return implement(billingContract)
      .$context<ApiContext>()
      .router({
        plan: api.plan.handler(({ input }) =>
          this.billing.plan(input.channel === "google_play" ? "google-play" : "web")
        ),
        createCheckout: admin.createCheckout.handler(async ({ input, context }) => {
          const checkout = await this.billing.checkout(input.offerId);
          setLocation(context, `/api/v1/checkouts/${encodeURIComponent(checkout.intentId)}`);
          return checkout;
        }),
        checkout: admin.checkout.handler(({ input }) =>
          this.billing.checkoutStatus(input.intentId)
        ),
        restorePurchases: admin.restorePurchases.handler(() => this.billing.restore()),
        googlePlayPurchaseIds: admin.googlePlayPurchaseIds.handler(({ input }) =>
          this.billing.googlePlayPurchaseIds(input.offerId ?? null)
        ),
      });
  }
}
