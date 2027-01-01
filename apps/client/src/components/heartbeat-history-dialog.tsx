import type { AppKind } from "@mimorii/contracts";
import { mimoriiApi, type Heartbeat, type HeartbeatEvent } from "../api/client";
import { ErrorState, LoadingState } from "./page-state";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/badge";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";
import { AppReportDetails } from "./app-report";
import { formatMilliseconds, formatRelative } from "../lib/format";

export function HeartbeatHistoryDialog({
  heartbeat,
  onClose,
  app = null,
}: {
  heartbeat: Heartbeat | null;
  onClose: () => void;
  app?: AppKind | null;
}) {
  const history = mimoriiApi().query.useInfiniteQuery(
    "get",
    "/heartbeats/{heartbeatId}/history",
    { params: { path: { heartbeatId: heartbeat?.id ?? "" }, query: { limit: 100 } } },
    {
      pageParamName: "cursor",
      initialPageParam: "",
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      enabled: Boolean(heartbeat),
      refetchInterval: heartbeat ? 30_000 : false,
    }
  );
  const events = history.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Dialog open={Boolean(heartbeat)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader title={heartbeat?.title ?? "Heartbeat history"} />
        {history.isLoading ? <LoadingState /> : null}
        {history.isLoadingError ? <ErrorState retry={() => void history.refetch()} /> : null}
        {events.length ? (
          <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-line">
            {events.map((event, index) => (
              <div
                key={event.id}
                className="grid gap-2 border-b border-line p-4 last:border-b-0 sm:grid-cols-[110px_1fr_auto]"
              >
                <StatusBadge status={eventStatus(event.type)}>{event.type}</StatusBadge>
                <div className="min-w-0">
                  {event.message ? <p className="text-sm">{event.message}</p> : null}
                  {app && Object.keys(event.metadata).length > 0 ? (
                    <AppReportDetails app={app} metadata={event.metadata} latest={index === 0} />
                  ) : Object.keys(event.metadata).length ? (
                    <p className="mt-1 break-all font-mono text-xs text-muted">
                      {JSON.stringify(event.metadata)}
                    </p>
                  ) : null}
                </div>
                <div className="text-right text-xs text-muted">
                  <p>{formatRelative(event.occurredAt)}</p>
                  {event.durationMs !== null ? <p>{formatMilliseconds(event.durationMs)}</p> : null}
                </div>
              </div>
            ))}
            {history.hasNextPage ? (
              <div className="grid p-3">
                <Button
                  variant="outline"
                  className="justify-self-center"
                  disabled={history.isFetchingNextPage}
                  onClick={() => void history.fetchNextPage()}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </div>
        ) : history.isSuccess ? (
          <div className="grid h-32 place-items-center text-sm text-muted">No heartbeat events</div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function eventStatus(type: HeartbeatEvent["type"]): "delivered" | "failed" | "active" {
  if (type === "failed" || type === "missed") return "failed";
  return type === "started" ? "active" : "delivered";
}
