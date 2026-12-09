import { StepUpDialog, type Methods } from "@pureportal/auth-react";
import { useState } from "react";
import { KitAuth } from "../components/kit-auth";
import { ApiError } from "./api";

interface PendingStepUp {
  methods: Methods;
  retry: () => void;
  cancel: () => void;
}

export function useStepUpGuard(email: string | null | undefined) {
  const [pending, setPending] = useState<PendingStepUp | null>(null);

  const guarded = <T,>(action: () => Promise<T>): Promise<T> =>
    action().catch((error: unknown) => {
      if (!(error instanceof ApiError) || !error.stepUp) throw error;
      const methods = error.stepUp;
      return new Promise<T>((resolve, reject) => {
        setPending({
          methods,
          retry: () => {
            setPending(null);
            action().then(resolve, reject);
          },
          cancel: () => {
            setPending(null);
            reject(error);
          },
        });
      });
    });

  const dialog = pending ? (
    <KitAuth mode="dark">
      <StepUpDialog
        methods={pending.methods}
        email={email ?? null}
        onVerified={pending.retry}
        onCancel={pending.cancel}
      />
    </KitAuth>
  ) : null;

  return { guarded, dialog };
}
