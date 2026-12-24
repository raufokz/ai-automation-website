import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  href,
  className,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  action?: string;
  href?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.08] bg-[#fbfbfc] px-6 py-14 text-center", className)}>
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-black/[0.08] bg-gradient-to-br from-indigo-500/15 to-violet-500/5">
        <Icon className="h-5 w-5 text-[#187adc]" />
      </span>
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>
      {action && href ? (
        <Button asChild size="sm" className="mt-4">
          <Link href={href}>{action}</Link>
        </Button>
      ) : null}
    </div>
  );
}
