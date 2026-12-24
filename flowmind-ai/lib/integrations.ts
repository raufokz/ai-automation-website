import type { IntegrationProvider } from "./types";

/**
 * Integration catalogue shared by the settings UI and API routes.
 * `envKeys` powers the "env ready" badges: they describe which server
 * credential is required before a provider can actually run.
 */
export interface IntegrationMeta {
  name: string;
  description: string;
  category: "AI" | "Email" | "Productivity" | "Messaging" | "Payments";
  envKeys: string[];
  oauth: boolean;
  docsUrl: string;
  note: string;
}

export const INTEGRATION_CATALOG: Record<IntegrationProvider, IntegrationMeta> = {
  openai: {
    name: "OpenAI",
    description: "Powers AI workflow nodes, chatbots, agents and lead scoring.",
    category: "AI",
    envKeys: ["OPENAI_API_KEY"],
    oauth: false,
    docsUrl: "https://platform.openai.com/api-keys",
    note: "Uses a server-side API key. Model calls are metered in credits.",
  },
  brevo: {
    name: "Brevo",
    description: "Sends marketing campaigns and workflow emails.",
    category: "Email",
    envKeys: ["BREVO_API_KEY", "BREVO_SENDER_EMAIL"],
    oauth: false,
    docsUrl: "https://developers.brevo.com/",
    note: "Add a verified sender address before live campaigns can send.",
  },
  google_sheets: {
    name: "Google Sheets",
    description: "Read and write rows for reporting and invoice workflows.",
    category: "Productivity",
    envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    oauth: true,
    docsUrl: "https://developers.google.com/sheets/api",
    note: "OAuth connection stores a refresh token per workspace.",
  },
  gmail: {
    name: "Gmail",
    description: "Send and read email inside workflows and agents.",
    category: "Email",
    envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    oauth: true,
    docsUrl: "https://developers.google.com/gmail/api",
    note: "Shares Google OAuth credentials with Google Sheets.",
  },
  slack: {
    name: "Slack",
    description: "Post workflow alerts and agent updates to channels.",
    category: "Messaging",
    envKeys: ["SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET"],
    oauth: true,
    docsUrl: "https://api.slack.com/authentication/oauth-v2",
    note: "Incoming webhooks also work through the generic HTTP node.",
  },
  stripe: {
    name: "Stripe",
    description: "Sync revenue data and power subscription billing.",
    category: "Payments",
    envKeys: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
    oauth: false,
    docsUrl: "https://stripe.com/docs/api",
    note: "Billing checkout uses STRIPE_PRICE_PRO and STRIPE_PRICE_BUSINESS.",
  },
  whatsapp: {
    name: "WhatsApp",
    description: "Connect chatbots to WhatsApp Business messaging.",
    category: "Messaging",
    envKeys: ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
    oauth: false,
    docsUrl: "https://developers.facebook.com/docs/whatsapp",
    note: "Meta app review is required before production messaging.",
  },
};

export const INTEGRATION_LIST = (Object.keys(INTEGRATION_CATALOG) as IntegrationProvider[]).map((provider) => ({
  provider,
  ...INTEGRATION_CATALOG[provider],
}));
