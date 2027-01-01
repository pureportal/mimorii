import {
  useBillingLinks,
  useCheckout,
  useOffers,
  usePlan,
  useRestore,
} from "@pureportal/billing-react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Sparkles } from "lucide-react";
import { useMemo } from "react";
import type { BillingOffer } from "../api/client";
import { ErrorState, LoadingState } from "../components/page-state";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { useAuth } from "../lib/auth";
import { planName } from "../lib/format";
import { billingApp, billingChannel, billingPlanKey, createBillingSource } from "../lib/billing";

export function PlanPage() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const source = useMemo(createBillingSource, []);
  const plan = usePlan(source);
  const links = useBillingLinks(billingApp, billingChannel);
  const refreshPlan = () => {
    plan.reload();
    void queryClient.invalidateQueries({ queryKey: billingPlanKey });
  };
  const checkout = useCheckout(source, { onCompleted: refreshPlan });
  const restore = useRestore(source, { onRestored: refreshPlan });
  const offers = useOffers(source);

  const sells = session!.user.isGlobalAdmin;
  const paid = Boolean(plan.data) && plan.data?.plan !== "free";
  if ((plan.loading && !plan.data) || (sells && !paid && offers.loading && !offers.data)) {
    return <LoadingState />;
  }
  if (!plan.data) return <ErrorState retry={() => plan.reload()} />;

  const busy = checkout.status === "starting" || checkout.status === "waiting";
  const failure = checkout.error ?? restore.error;
  const failureMessage = failure
    ? failure instanceof Error
      ? failure.message
      : "Request failed"
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card data-guide-page="plan-summary">
        <CardHeader>
          <h2 className="font-display text-lg font-bold">Plan</h2>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="font-display text-2xl font-bold" data-testid="current-plan">
            {planName(plan.data.plan)}
          </p>
          {sells && !paid ? (
            <OfferList
              offers={offers.data ?? []}
              disabled={busy}
              onUpgrade={(id) => void checkout.start(id)}
            />
          ) : null}
          {sells ? (
            <div className="flex flex-wrap items-center gap-2">
              {paid && links.plan ? <ExternalButton href={links.plan} label="Manage plan" /> : null}
              {paid && links.cancel ? (
                <ExternalButton href={links.cancel} label="Cancel subscription" />
              ) : null}
              <Button
                variant="outline"
                disabled={restore.status === "starting"}
                onClick={() => void restore.restore()}
              >
                Restore purchase
              </Button>
              <p
                role="alert"
                className="min-h-[3lh] min-w-0 basis-full break-words text-sm text-danger sm:min-h-[2lh] sm:flex-1 sm:basis-0"
              >
                {checkout.status === "refused" ? "Purchase refused" : failureMessage}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        <a href={links.legal.terms} target="_blank" rel="noreferrer" className="hover:text-ink">
          Terms
        </a>
        <a href={links.legal.privacy} target="_blank" rel="noreferrer" className="hover:text-ink">
          Privacy
        </a>
        <a href={links.legal.eula} target="_blank" rel="noreferrer" className="hover:text-ink">
          EULA
        </a>
      </nav>
    </div>
  );
}

function OfferList({
  offers,
  disabled,
  onUpgrade,
}: {
  offers: readonly OfferSummary[];
  disabled: boolean;
  onUpgrade: (offerId: string) => void;
}) {
  if (offers.length === 0) return null;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {offers.map((offer) => (
        <li key={offer.offerId} className="flex items-center justify-between gap-3 px-4 py-3">
          <span>
            <span className="font-semibold">{planName(offer.plan)}</span>{" "}
            <span className="text-muted">{offerPrice(offer)}</span>
          </span>
          <Button variant="coral" disabled={disabled} onClick={() => onUpgrade(offer.offerId)}>
            <Sparkles /> Upgrade
          </Button>
        </li>
      ))}
    </ul>
  );
}

function ExternalButton({ href, label }: { href: string; label: string }) {
  return (
    <Button asChild variant="outline">
      <a href={href} target="_blank" rel="noreferrer">
        {label} <ExternalLink />
      </a>
    </Button>
  );
}

type OfferSummary = Pick<BillingOffer, "offerId" | "plan" | "kind" | "interval" | "price">;

export function offerPrice(offer: OfferSummary): string {
  const amount = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: offer.price.currency,
  }).format(offer.price.amountMinor / 100);
  if (offer.kind === "one_time") return `${amount} lifetime`;
  return `${amount} / ${offer.interval}`;
}
