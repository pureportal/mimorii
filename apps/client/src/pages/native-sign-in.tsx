import { ServerCog } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Field, FieldError, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { getServerUrl, setServerUrl } from "../lib/api";
import { useAuth } from "../lib/auth";
import { signInWithBrowser } from "../lib/native-sign-in";

export function NativeSignIn() {
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();
  const [server, setServer] = useState(getServerUrl());
  const [showServer, setShowServer] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await signInWithBrowser(setServerUrl(server));
      await refreshIdentity();
      void navigate("/app", { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign-in failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-120 items-start justify-center px-5 py-10">
      <Card className="w-full max-w-md p-6">
        <form className="grid gap-5" onSubmit={signIn}>
          <h1 className="font-display text-2xl font-bold">Sign in</h1>
          <Button type="submit" variant="coral" disabled={pending}>
            Sign in
          </Button>
          {showServer ? (
            <Field>
              <FieldLabel htmlFor="server">Server URL</FieldLabel>
              <Input
                id="server"
                type="url"
                value={server}
                onChange={(event) => setServer(event.target.value)}
                required
              />
            </Field>
          ) : (
            <Button type="button" variant="ghost" onClick={() => setShowServer(true)}>
              <ServerCog className="size-4" /> Server
            </Button>
          )}
          <FieldError role="alert" className="min-h-[2lh]">
            {error}
          </FieldError>
        </form>
      </Card>
    </main>
  );
}
