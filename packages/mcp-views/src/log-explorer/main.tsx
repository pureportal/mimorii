import { useEffect, useState } from "react";
import { formatDateTime } from "../shared/format";
import { FullscreenButton } from "../shared/fullscreen-button";
import { mount } from "../shared/mount";
import { callTool, useView } from "../shared/use-view";
import { LogRow } from "./log-row";
import type { LogPage, LogSearch } from "./types";
import "./log-explorer.css";

const PAGE_SIZE = 100;
const CONTEXT_DELAY_MS = 800;

function LogExplorerView() {
  const { app, data, context, failed, setData } = useView<LogSearch>("log-explorer", [
    "inline",
    "fullscreen",
  ]);
  const [draft, setDraft] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const locale = context.locale;
  const query = draft ?? data?.query ?? "";

  useEffect(() => {
    if (!app || !data) return undefined;
    const timer = setTimeout(() => {
      void app.updateModelContext({
        structuredContent: {
          query: data.query,
          from: data.from,
          to: data.to,
          shownEntries: data.items.length,
          moreAvailable: data.nextCursor !== null,
        },
      });
    }, CONTEXT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [app, data]);

  async function run(action: () => Promise<LogSearch>) {
    setLoading(true);
    setError("");
    try {
      setData(await action());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t load logs. Try again.");
    } finally {
      setLoading(false);
    }
  }

  function search() {
    if (!app || !data) return;
    void run(async () => {
      const result = await callTool<LogSearch>(app, "show_logs", {
        teamId: data.teamId,
        query,
        from: data.from,
        to: data.to,
      });
      setDraft(null);
      return result;
    });
  }

  function loadMore() {
    if (!app || !data?.nextCursor) return;
    void run(async () => {
      const page = await callTool<LogPage>(app, "search_logs", {
        teamId: data.teamId,
        query: data.query,
        from: data.from,
        to: data.to,
        cursor: data.nextCursor,
        limit: PAGE_SIZE,
      });
      return { ...data, items: [...data.items, ...page.items], nextCursor: page.nextCursor };
    });
  }

  return (
    <main className="view">
      <header className="bar">
        <div>
          <h1>Logs</h1>
          {data ? (
            <span className="muted">
              {formatDateTime(data.from, locale)} – {formatDateTime(data.to, locale)}
            </span>
          ) : null}
        </div>
        <FullscreenButton app={app} context={context} />
      </header>
      {data ? (
        <div className="search" role="search">
          <input
            aria-label="Query"
            value={query}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") search();
            }}
            placeholder='{service="api"} |= "timeout"'
            spellCheck={false}
          />
          <button type="button" onClick={search} disabled={loading}>
            Search
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {failed && !data ? <p className="error">Couldn’t load logs.</p> : null}
      {data ? (
        data.items.length === 0 ? (
          <p className="muted">No entries</p>
        ) : (
          <ul className="logs">
            {data.items.map((entry) => (
              <LogRow key={entry.id} entry={entry} locale={locale} />
            ))}
          </ul>
        )
      ) : failed ? null : (
        <div className="skeleton" aria-busy="true" />
      )}
      {data?.nextCursor ? (
        <button type="button" onClick={loadMore} disabled={loading}>
          {loading ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </main>
  );
}

mount(<LogExplorerView />);
