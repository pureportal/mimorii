import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import {
  activeSnapshot,
  getLimit,
  HubError,
  LicenceClient,
  PAYMENTS_UNAVAILABLE_MESSAGE,
  PaymentsUnavailableError,
  REFRESH_INTERVAL_MS,
  type CheckoutIntent,
  type EntitlementSnapshot,
} from "@pureportal/billing";
import { offersFor, type Channel, type ChannelOffer } from "@pureportal/billing-catalog";
import type { BillingEntitlement, BillingLimit } from "@mimorii/contracts";
import { appRoutes } from "@mimorii/contracts";
import { publicBaseUrl } from "../common/public-url.js";
import type { BillingCheckout, BillingPlan, BillingPurchaseIds } from "../contract/billing.js";

export const BILLING_APP = "mimorii";
export const LICENCE_CLIENT = Symbol("LICENCE_CLIENT");

export class EntitlementRequiredException extends HttpException {
  constructor(entitlement: BillingEntitlement) {
    super(
      {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        code: "entitlement_required",
        entitlement,
        message: "Upgrade to use this feature",
      },
      HttpStatus.PAYMENT_REQUIRED
    );
  }
}

@Injectable()
export class BillingService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BillingService.name);
  private stopRefreshing: (() => void) | null = null;

  constructor(@Inject(LICENCE_CLIENT) private readonly licence: LicenceClient) {}

  onApplicationBootstrap(): void {
    if (process.env.MIMORII_SCHEDULER_ENABLED === "false") return;
    this.stopRefreshing = this.licence.startRefreshing(REFRESH_INTERVAL_MS.server, (error) =>
      this.logger.warn(`Licence refresh failed: ${describe(error)}`)
    );
  }

  onApplicationShutdown(): void {
    this.stopRefreshing?.();
  }

  async snapshot(): Promise<EntitlementSnapshot> {
    return activeSnapshot(BILLING_APP, (await this.licence.current()).snapshot);
  }

  async has(entitlement: BillingEntitlement): Promise<boolean> {
    return (await this.snapshot()).entitlements.includes(entitlement);
  }

  async require(entitlement: BillingEntitlement): Promise<void> {
    if (!(await this.has(entitlement))) throw new EntitlementRequiredException(entitlement);
  }

  async withinLimit(limit: BillingLimit, used: number): Promise<boolean> {
    const maximum = getLimit(BILLING_APP, await this.snapshot(), limit);
    return maximum === null || used < maximum;
  }

  async requireCapacity(
    limit: BillingLimit,
    entitlement: BillingEntitlement,
    used: number
  ): Promise<void> {
    if (!(await this.withinLimit(limit, used))) throw new EntitlementRequiredException(entitlement);
  }

  async plan(channel: Channel): Promise<BillingPlan> {
    const stored = await this.licence.current();
    if (stored.holderId) {
      await this.licence.refresh().catch((error: unknown) => {
        this.logger.warn(`Licence refresh failed: ${describe(error)}`);
      });
    }
    const snapshot = await this.snapshot();
    return {
      plan: snapshot.plan,
      entitlements: [...snapshot.entitlements],
      limits: { ...snapshot.limits },
      validUntil: snapshot.validUntil?.toISOString() ?? null,
      offers: offersFor(BILLING_APP, channel).map((offer) => this.offer(offer)),
    };
  }

  async checkout(offerId: string): Promise<BillingCheckout> {
    const intent = await this.hub(() =>
      this.licence.checkout(offerId, `${publicBaseUrl()}${appRoutes.plan}`)
    );
    return this.checkoutOf(intent);
  }

  async checkoutStatus(intentId: string): Promise<BillingCheckout> {
    const intent = await this.hub(() =>
      this.licence.withCredential(({ credential }) =>
        this.licence.hub.checkoutIntent(intentId, credential)
      )
    );
    if (intent.status === "completed") await this.hub(() => this.licence.refresh());
    return this.checkoutOf(intent);
  }

  async restore(): Promise<{ url: string }> {
    const link = await this.hub(() => this.licence.restore(`${publicBaseUrl()}${appRoutes.plan}`));
    return { url: link.url };
  }

  async googlePlayPurchaseIds(offerId: string | null): Promise<BillingPurchaseIds> {
    const ids = await this.hub(() =>
      this.licence.withCredential(({ credential }) =>
        this.licence.hub.googlePlayPurchaseIds(offerId === null ? {} : { offerId }, credential)
      )
    );
    return {
      obfuscatedAccountId: ids.obfuscatedAccountId,
      obfuscatedProfileId: ids.obfuscatedProfileId,
      binding: ids.binding,
      expiresAt: ids.expiresAt,
    };
  }

  private offer(offer: ChannelOffer): BillingPlan["offers"][number] {
    return {
      offerId: offer.offerId,
      plan: offer.plan,
      kind: offer.kind,
      interval: offer.interval,
      price: { amountMinor: offer.price.amountMinor, currency: offer.price.currency },
    };
  }

  private checkoutOf(intent: CheckoutIntent): BillingCheckout {
    return { intentId: intent.id, url: intent.url, status: intent.status };
  }

  private async hub<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof PaymentsUnavailableError) {
        throw new HttpException(
          { statusCode: HttpStatus.SERVICE_UNAVAILABLE, message: PAYMENTS_UNAVAILABLE_MESSAGE },
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }
      if (error instanceof HubError) {
        throw new HttpException(
          { statusCode: HttpStatus.CONFLICT, code: error.code, message: error.message },
          HttpStatus.CONFLICT
        );
      }
      throw error;
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}
