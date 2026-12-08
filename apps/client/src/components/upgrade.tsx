import { appRoutes } from "@mimorii/contracts";
import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "./page-state";
import { Button, type ButtonProps } from "./ui/button";

export function UpgradeButton({ size = "md" }: { size?: ButtonProps["size"] }) {
  return (
    <Button asChild variant="coral" size={size}>
      <Link to={appRoutes.plan}>
        <Sparkles /> Upgrade
      </Link>
    </Button>
  );
}

export function UpgradeState({ title }: { title: string }) {
  return <EmptyState title={title} illustration="empty" action={<UpgradeButton />} />;
}
