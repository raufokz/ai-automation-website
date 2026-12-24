import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { isDbConfigured } from "@/lib/db/config";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (isDbConfigured()) {
    // A database hiccup must still leave the sign-in form usable.
    const user = await getSessionUser().catch(() => null);
    if (user) redirect("/dashboard");
  }

  return (
    <main className="relative grid min-h-screen lg:grid-cols-2">
      <div className="relative flex items-center justify-center px-5 py-10 sm:px-8">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(50%_50%_at_50%_0%,rgba(63,123,247,0.1),transparent_70%),#ffffff]" />
        <div className="absolute inset-0 -z-10 soft-grid opacity-50" />
        {children}
      </div>

      <aside className="relative hidden overflow-hidden border-l border-black/[0.06] bg-[#f1efee] lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_20%_10%,rgba(63,123,247,0.18),transparent_60%),radial-gradient(50%_50%_at_80%_80%,rgba(131,131,235,0.14),transparent_60%)]" />
        <div className="absolute inset-0 dot-grid opacity-25" />
        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#22c55e]/20 bg-white/70 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-600 backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22c55e]" />
              Trusted by 2,400+ revenue teams
            </div>
            <h2 className="mt-8 max-w-md font-display text-[42px] font-medium leading-[1.04] tracking-[-0.04em] text-[#1f2a47] xl:text-[52px]">
              Build the automations your team will actually use.
            </h2>
            <p className="mt-5 max-w-md text-[14px] leading-relaxed text-slate-600">
              Workflows, chatbots, email, CRM and AI agents — connected in one workspace, billed by simple
              credits.
            </p>
          </div>

          <div className="space-y-4">
            {[
              { title: "Visual workflow builder", desc: "21 node types, live logs, 5 credits per AI node." },
              { title: "Chatbots on your data", desc: "RAG over your docs with citations." },
              { title: "Credits you can predict", desc: "See the cost before every AI action runs." },
            ].map((item, i) => (
              <div key={item.title} className="flex gap-4 rounded-2xl border border-black/[0.05] bg-white/70 p-4 backdrop-blur">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#3f7bf7]/[0.1] font-mono text-[11px] font-medium text-[#187adc]">
                  0{i + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1f2a47]">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
            No credit card · 1,000 free credits · Cancel anytime
          </p>
        </div>
      </aside>
    </main>
  );
}
