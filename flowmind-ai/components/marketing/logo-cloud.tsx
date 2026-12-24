import { Activity, BarChart3, Bot, BrainCircuit, Mail, Users, Workflow, Zap } from "lucide-react";

const companies = [
  { name: "Northstar", icon: Activity },
  { name: "Lumen Labs", icon: Zap },
  { name: "Harborline", icon: Workflow },
  { name: "Vistro", icon: BarChart3 },
  { name: "Brightpath", icon: BrainCircuit },
  { name: "Meridian", icon: Users },
  { name: "Codelink", icon: Bot },
  { name: "Webgear", icon: Mail },
];

export function LogoCloud() {
  const track = [...companies, ...companies];

  return (
    <section className="border-y border-black/[0.06] bg-white py-9">
      <div className="container">
        <p className="text-center font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-slate-400">
          Trusted by revenue teams at
        </p>
      </div>
      <div className="marquee-mask mt-6 overflow-hidden">
        <div className="marquee-track items-center gap-10 px-6">
          {track.map((company, index) => (
            <span
              key={`${company.name}-${index}`}
              className="flex shrink-0 items-center gap-2.5 font-display text-lg font-semibold tracking-[-0.03em] text-slate-400 transition-colors duration-300 hover:text-[#1f2a47]"
            >
              <span className="grid h-7 w-7 place-items-center rounded-lg border border-black/[0.06] bg-[#f9fafb]">
                <company.icon className="h-3.5 w-3.5" />
              </span>
              {company.name}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
