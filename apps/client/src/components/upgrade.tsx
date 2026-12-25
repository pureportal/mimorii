import { appRoutes } from "@mimorii/contracts";
import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { EmptyState } from "./page-state";
import { Button, type ButtonProps } from "./ui/button";

type UpgradeProps = { size?: ButtonProps["size"] };

export function UpgradeButton({ size = "md" }: UpgradeProps) {
  const { session } = useAuth();
  if (!session?.user.isGlobalAdmin) return null;
  return (
    <Button asChild variant="coral" size={size}>
      <Link to={appRoutes.plan}>
        <Sparkles /> Upgrade
      </Link>
    </Button>
  );
}

export function UpgradeNotice({ size }: UpgradeProps) {
  const { session } = useAuth();
  return session?.user.isGlobalAdmin ? (
    <UpgradeButton size={size} />
  ) : (
    <p className="text-sm text-muted">An administrator can unlock this with Mimorii Plus.</p>
  );
}

export function UpgradeState({ title }: { title: string }) {
  return <EmptyState title={title} illustration="empty" action={<UpgradeNotice />} />;
}
