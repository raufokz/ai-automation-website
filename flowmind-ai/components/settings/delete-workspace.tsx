"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

export function DeleteWorkspace({ name, disabled }: { name: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await api("/api/workspace", "DELETE", { confirm });
      // A full reload so nothing from the deleted workspace stays on screen.
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" className="border-red-200 text-red-600 hover:bg-red-50" disabled={disabled} onClick={() => setOpen(true)}>
        <Trash2 className="h-3.5 w-3.5" /> Delete workspace
      </Button>
      <Dialog open={open} onOpenChange={(value) => (setOpen(value), setConfirm(""))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              Everything in this workspace is deleted for good and cannot be brought back: workflows, chatbots, contacts, campaigns, documents,
              forms, tables, bookings, recordings and history. Type the workspace name to confirm.
            </DialogDescription>
          </DialogHeader>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={name} aria-label="Workspace name" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={remove} disabled={busy || confirm !== name} className="bg-red-600 hover:bg-red-700">
              {busy ? "Deleting..." : "Delete for good"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
