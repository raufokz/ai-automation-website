"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./section-heading";
import { Reveal } from "./reveal";

const faqs = [
  {
    q: "How do credits work?",
    a: "Every AI action has a transparent credit cost: 1 credit per chatbot message, 5 credits per AI workflow node, 10 credits per AI agent task and 2 credits per AI lead score. Non-AI actions like sending an email or updating a sheet are free. You can see every deduction in the credit ledger.",
  },
  {
    q: "Which AI models can I use?",
    a: "On a self-hosted install, add a free Groq or Google Gemini key, an OpenRouter key, a local Ollama, or your own OpenAI key. Credits still apply per workspace so usage stays under control.",
  },
  {
    q: "What happens when I run out of credits?",
    a: "AI actions are blocked with a clear upgrade prompt before they run — you never get a surprise charge. Your workflows and data stay intact. Upgrade your plan, or wait for the monthly reset, and everything resumes.",
  },
  {
    q: "How does chatbot training work?",
    a: "Upload PDF or text files, or paste a website URL. AI Automation extracts the text and splits it into passages. For each question the most relevant passages are found and given to the model, and the reply lists the documents it drew from.",
  },
  {
    q: "Is my data isolated between workspaces?",
    a: "Yes. Records are scoped by workspace, and every signed-in request is checked on the server so members only see data from the workspace they belong to. Passwords are hashed and saved email credentials are encrypted.",
  },
  {
    q: "Do you support teams and roles?",
    a: "Workspaces support Owner, Admin and Member roles. Owners manage billing and the team, admins manage members and integrations, and members build workflows and use the tools. Invites are sent by email once a mail provider is configured.",
  },
  {
    q: "Can I cancel or change plans anytime?",
    a: "Yes. Open Billing and choose Manage or cancel subscription to change plan, update your card or cancel in Stripe's billing portal. Your data remains available on the Free plan.",
  },
  {
    q: "What integrations are available today?",
    a: "Working today: Groq, Gemini and OpenAI models, any SMTP mailbox, Gmail or Brevo for email, Google Sheets through Apps Script, Slack webhooks, Stripe billing, incoming webhooks and forms, outgoing HTTP requests, a website chat widget with live hand-over, and Telegram bots. WhatsApp is not available yet.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="border-t border-black/[0.06] bg-white py-24 sm:py-28">
      <div className="container grid gap-12 lg:grid-cols-[0.85fr_1.15fr]">
        <Reveal>
          <div>
            <SectionHeading
              align="left"
              kicker="FAQ"
              title={
                <>
                  Questions,{" "}
                  <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">
                    answered
                  </span>
                </>
              }
              description="Everything you need to know about credits, data, integrations and billing."
            />
            <div className="mt-7 rounded-[24px] border border-black/[0.06] bg-[#f9fafb] p-6">
              <p className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#1f2a47]">Still curious?</p>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
                Create a workspace and build your first workflow in minutes. No credit card, no sales call.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-4 group">
                <Link href="/signup">
                  Start free{" "}
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              </Button>
            </div>
          </div>
        </Reveal>
        <Reveal delay={0.08}>
          <Accordion type="single" collapsible defaultValue="item-0" className="w-full">
            {faqs.map((faq, index) => (
              <AccordionItem key={faq.q} value={`item-${index}`} className="border-b border-black/[0.07]">
                <AccordionTrigger className="py-5 text-left font-display text-[15px] font-medium tracking-[-0.01em] text-[#1f2a47] hover:no-underline hover:text-[#187adc]">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-[13px] leading-relaxed text-slate-500">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </section>
  );
}
