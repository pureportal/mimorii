import { Download, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { apiBlob } from "../lib/api";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";

export function PersonalDataCard() {
  const [downloading, setDownloading] = useState(false);
  async function download() {
    setDownloading(true);
    try {
      const file = await apiBlob("/v1/personal-data-exports");
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mimorii-personal-data.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
            <ShieldCheck />
          </span>
          <h2 className="font-display font-bold">Your data</h2>
        </div>
      </CardHeader>
      <CardContent>
        <Button variant="outline" disabled={downloading} onClick={() => void download()}>
          <Download /> Download my data
        </Button>
      </CardContent>
    </Card>
  );
}
