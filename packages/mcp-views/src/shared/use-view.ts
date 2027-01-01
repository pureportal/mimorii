import {
  useApp,
  useHostStyles,
  type App,
  type McpUiDisplayMode,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps/react";
import { useLayoutEffect, useState } from "react";
import { version } from "../../package.json";

export interface ViewState<TData> {
  app: App | null;
  data: TData | null;
  input: Record<string, unknown>;
  context: McpUiHostContext;
  failed: boolean;
  setData: (data: TData) => void;
}

export function useView<TData>(name: string, displayModes: McpUiDisplayMode[]): ViewState<TData> {
  const [data, setData] = useState<TData | null>(null);
  const [input, setInput] = useState<Record<string, unknown>>({});
  const [context, setContext] = useState<McpUiHostContext>({});
  const [toolFailed, setToolFailed] = useState(false);
  const { app, error } = useApp({
    appInfo: { name: `mimorii-${name}`, version },
    capabilities: { availableDisplayModes: displayModes },
    onAppCreated(created) {
      created.ontoolinput = (params) => setInput(params.arguments ?? {});
      created.ontoolresult = (result) => {
        setToolFailed(result.isError === true);
        if (!result.isError) setData(result.structuredContent as TData);
      };
      created.onhostcontextchanged = () => setContext({ ...created.getHostContext() });
    },
  });
  useHostStyles(app, app?.getHostContext());

  useLayoutEffect(() => {
    if (app) setContext({ ...app.getHostContext() });
  }, [app]);

  useLayoutEffect(() => {
    const insets = context.safeAreaInsets;
    if (!insets) return;
    const style = document.documentElement.style;
    style.setProperty("--safe-top", `${insets.top}px`);
    style.setProperty("--safe-right", `${insets.right}px`);
    style.setProperty("--safe-bottom", `${insets.bottom}px`);
    style.setProperty("--safe-left", `${insets.left}px`);
  }, [context.safeAreaInsets]);

  return { app, data, input, context, failed: toolFailed || error !== null, setData };
}

export async function callTool<TResult>(
  app: App,
  name: string,
  args: Record<string, unknown>
): Promise<TResult> {
  const result = await app.callServerTool({ name, arguments: args });
  if (result.isError) {
    const message = result.content.find((item) => item.type === "text");
    throw new Error(message?.type === "text" ? message.text : `${name} failed`);
  }
  return result.structuredContent as TResult;
}
