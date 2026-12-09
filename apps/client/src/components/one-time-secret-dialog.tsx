import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";

export function OneTimeSecretDialog({
  title,
  secret,
  onClose,
}: {
  title: string;
  secret: string | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  function close() {
    setCopied(false);
    onClose();
  }

  return (
    <Dialog
      open={Boolean(secret)}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader title={title}>Copy it now. It is shown once.</DialogHeader>
        <div className="flex gap-2">
          <Input value={secret ?? ""} readOnly className="font-mono" />
          <Button
            variant="outline"
            size="icon"
            aria-label={`Copy ${title.toLowerCase()}`}
            onClick={async () => {
              if (!secret) return;
              try {
                await navigator.clipboard.writeText(secret);
                setCopied(true);
              } catch {
                toast.error("Could not copy");
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        <Button onClick={close}>Done</Button>
      </DialogContent>
    </Dialog>
  );
}
