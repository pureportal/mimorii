import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { toast, Toaster } from "sonner";
import { App } from "./app";
import { AndroidRouteBackHandler } from "./components/android-route-back-handler";
import { PushEndpointSync } from "./components/push-endpoint-sync";
import { UsageAnalytics } from "./components/usage-analytics";
import { AuthProvider } from "./lib/auth";
import { LocaleProvider } from "./lib/locale";
import { applicationRuntime } from "./lib/runtime";
import "sonner/dist/styles.css";
import "./styles.css";

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.state.data !== undefined) toast.error(error.message, { id: "refetch-failed" });
    },
  }),
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});

const root = createRoot(document.getElementById("root")!);

root.render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AndroidRouteBackHandler enabled={applicationRuntime === "android-client"} />
        <LocaleProvider>
          <AuthProvider>
            <App />
            <PushEndpointSync />
            <Toaster
              position="top-right"
              theme="dark"
              richColors
              closeButton
              offset={{
                top: "calc(1rem + var(--safe-area-top))",
                right: "calc(1rem + var(--safe-area-right))",
              }}
              mobileOffset={{
                top: "calc(0.75rem + var(--safe-area-top))",
                right: "calc(0.75rem + var(--safe-area-right))",
                left: "calc(0.75rem + var(--safe-area-left))",
              }}
            />
            <UsageAnalytics />
          </AuthProvider>
        </LocaleProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
