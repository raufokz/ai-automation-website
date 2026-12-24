"use client";

import Link from "next/link";
import { ArrowRight, Sparkles, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PLAN_LIST } from "@/lib/plans";
import { formatNumber } from "@/lib/utils";

/**
 * Shown whenever a server route returns 402 `credits_exhausted`.
 * The block happens server-side *before* the AI action runs, so no partial
 * work or charge occurs.
 */
export function UpgradeDialog({
  open,
  onOpenChange,
  actionLabel = "AI action",
  required,
  remaining,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel?: string;
  required?: number;
  remaining?: number;
}) {
  const recommended = PLAN_LIST[1];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="mb-1 grid h-10 w-10 place-items-center rounded-xl border border-amber-400/20 bg-amber-500/10">
            <Zap className="h-5 w-5 text-amber-300" />
          </div>
          <DialogTitle>You&apos;ve run out of credits</DialogTitle>
          <DialogDescription>
            This {actionLabel} needs {required ?? "more"} credits
            {typeof remaining === "number" ? ` and you have ${formatNumber(remaining)} left` : ""}. Nothing was
            charged or executed. Upgrade to keep your automations running.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {PLAN_LIST.slice(1).map((plan) => (
            <div
              key={plan.id}
              className="flex items-center gap-3 rounded-xl border border-black/[0.07] bg-[#f9fafb] p-3"
            >
              <div
                className={
                  plan.id === "pro"
                    ? "grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#3f7bf7]/15 to-[#8383eb]/10 text-[#187adc]"
                    : "grid h-8 w-8 place-items-center rounded-lg bg-black/[0.03] text-muted-foreground"
                }
              >
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="flex-1">
                <p className="text-xs font-semibold">
                  {plan.name} <span className="text-muted-foreground">· ${plan.price}/mo</span>
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {plan.credits === null
                    ? "Unlimited credits, workflows and emails"
                    : `${plan.credits.toLocaleString()} credits · ${plan.workflows} workflows · ${plan.emails?.toLocaleString() ?? "unlimited"} emails`}
                </p>
              </div>
              {plan.id === "pro" ? <Badge variant="violet">Popular</Badge> : null}
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Not now
          </Button>
          <Button asChild>
            <Link href={`/dashboard/billing?upgrade=${recommended.id}`} onClick={() => onOpenChange(false)}>
              Upgrade plan <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
