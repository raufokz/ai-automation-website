/**
 * Plan catalogue — the single source of truth for entitlements.
 * Prices are monthly in USD. `null` means unlimited.
 */
export type PlanId = "free" | "pro" | "business";

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  price: number;
  credits: number | null;
  workflows: number | null;
  chatbots: number | null;
  emails: number | null;
  agents: number | null;
  seats: number | null;
  features: string[];
  highlighted?: boolean;
  cta: string;
  stripePriceEnv?: string;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Explore the platform and ship your first automation.",
    price: 0,
    credits: 1_000,
    workflows: 3,
    chatbots: 1,
    emails: 300,
    agents: 1,
    seats: 2,
    cta: "Start free",
    features: [
      "1,000 AI credits / month",
      "3 active workflows",
      "1 chatbot",
      "300 marketing emails / month",
      "1 AI agent",
      "2 workspace seats",
      "Community support",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "For teams turning automation into a growth engine.",
    price: 19,
    credits: 10_000,
    workflows: 20,
    chatbots: 5,
    emails: 10_000,
    agents: 10,
    seats: 10,
    highlighted: true,
    cta: "Upgrade to Pro",
    stripePriceEnv: "STRIPE_PRICE_PRO",
    features: [
      "10,000 AI credits / month",
      "20 active workflows",
      "5 chatbots with RAG training",
      "10,000 marketing emails / month",
      "10 AI agents",
      "10 workspace seats",
      "Priority support",
      "Advanced analytics",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    tagline: "Unlimited scale with governance and dedicated support.",
    price: 49,
    credits: null,
    workflows: null,
    chatbots: null,
    emails: null,
    agents: null,
    seats: null,
    cta: "Upgrade to Business",
    stripePriceEnv: "STRIPE_PRICE_BUSINESS",
    features: [
      "Unlimited AI credits",
      "Unlimited workflows",
      "Unlimited chatbots",
      "Unlimited marketing emails",
      "Unlimited AI agents",
      "Unlimited seats",
      "Dedicated success manager",
    ],
  },
};

export const PLAN_LIST = [PLANS.free, PLANS.pro, PLANS.business];

/** Cost of each metered AI action, in credits. */
export const CREDIT_COSTS = {
  chatbot_message: 1,
  ai_node_run: 5,
  agent_task: 10,
  ai_lead_score: 2,
  email_send: 0,
  embedding_job: 3,
  seo_audit: 3,
} as const;

export type CreditAction = keyof typeof CREDIT_COSTS;

export const CREDIT_LABELS: Record<CreditAction, string> = {
  chatbot_message: "Chatbot message",
  ai_node_run: "AI workflow node",
  agent_task: "AI agent task",
  ai_lead_score: "AI lead score",
  email_send: "Email send",
  embedding_job: "Knowledge embedding job",
  seo_audit: "SEO audit",
};

export function planFor(id: string | null | undefined): Plan {
  if (id === "pro" || id === "business") return PLANS[id];
  return PLANS.free;
}

export function limitLabel(limit: number | null) {
  return limit === null ? "Unlimited" : new Intl.NumberFormat("en-US").format(limit);
}
