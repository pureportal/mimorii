import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { mimoriiApi } from "../api/client";
import { useAuth } from "../lib/auth";
import { useOperatorLegal } from "../lib/operator-legal";

export function InvitePage() {
  const { token = "" } = useParams();
  const { session, refreshIdentity } = useAuth();
  const legal = useOperatorLegal();
  const navigate = useNavigate();
  const [state, setState] = useState<"ready" | "accepting" | "error">("ready");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!session || state !== "ready") return;
    setState("accepting");
    void mimoriiApi()
      .client.POST("/team-invitations/accept", { body: { token } })
      .then(async () => {
        await refreshIdentity();
        void navigate("/app", { replace: true });
      })
      .catch((error: Error) => {
        setMessage(error.message);
        setState("error");
      });
  }, [navigate, refreshIdentity, session, state, token]);

  return (
    <main className="grid place-items-center px-5 py-12">
      <Card className="w-full max-w-md p-7 text-center">
        <h1 className="font-display text-2xl font-black">Team invitation</h1>
        {!session ? (
          <>
            <p className="mt-3 text-sm text-muted">Sign in with the invited email.</p>
            <Button asChild variant="coral" className="mt-6">
              <Link to={`/sign-in?returnTo=${encodeURIComponent(`/invite/${token}`)}`}>
                Sign in
              </Link>
            </Button>
          </>
        ) : state === "error" ? (
          <>
            <p className="mt-3 text-sm text-danger">{message}</p>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/app">Open overview</Link>
            </Button>
          </>
        ) : (
          <p className="mt-4 text-sm text-muted">Joining team…</p>
        )}
        {legal ? (
          <a
            href={legal.privacy}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-block text-xs font-semibold text-violet-strong"
          >
            Privacy policy
          </a>
        ) : null}
      </Card>
    </main>
  );
}
