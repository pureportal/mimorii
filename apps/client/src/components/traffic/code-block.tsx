import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { SwapLabel } from "../ui/swap-label";

export function CodeBlock({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      toast.error("Copy failed. Select the code and copy it manually.");
    }
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-xs font-semibold">{label}</p>
        <Button variant="ghost" size="sm" onClick={() => void copy()}>
          <SwapLabel
            value={copied ? "copied" : "copy"}
            options={{
              copy: (
                <>
                  <Copy /> Copy
                </>
              ),
              copied: (
                <>
                  <Check /> Copied
                </>
              ),
            }}
          />
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-xl bg-ink/5 p-3 font-mono text-xs leading-5">
        {code}
      </pre>
    </div>
  );
}
