import type { App, McpUiHostContext } from "@modelcontextprotocol/ext-apps/react";

interface FullscreenButtonProps {
  app: App | null;
  context: McpUiHostContext;
}

export function FullscreenButton({ app, context }: FullscreenButtonProps) {
  const available = context.availableDisplayModes?.includes("fullscreen") ?? false;
  if (!app || !available || context.displayMode === "fullscreen") return null;
  return (
    <button type="button" onClick={() => void app.requestDisplayMode({ mode: "fullscreen" })}>
      Expand
    </button>
  );
}
