import { z } from "zod";

/**
 * Shared request validation for workflow APIs.
 * Keeping the schema in one place means the builder, templates and future
 * triggers all accept exactly the same definition shape.
 */

export const workflowNodeDataSchema = z
  .object({
    label: z.string().min(1).max(160),
    kind: z.enum(["trigger", "action", "ai", "condition", "delay", "loop"]),
    subtype: z.string().min(1).max(80),
    description: z.string().max(500).optional(),
    config: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),
  })
  .passthrough();

export const workflowNodeSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.literal("ai-automation").default("ai-automation"),
  position: z.object({ x: z.number(), y: z.number() }),
  data: workflowNodeDataSchema,
});

export const workflowEdgeSchema = z.object({
  id: z.string().min(1).max(120),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().nullish(),
  label: z.string().max(80).optional(),
  animated: z.boolean().optional(),
});

export const workflowDefinitionSchema = z
  .object({
    nodes: z.array(workflowNodeSchema).max(200),
    edges: z.array(workflowEdgeSchema).max(500),
  })
  .superRefine((definition, ctx) => {
    const ids = new Set<string>();
    for (const node of definition.nodes) {
      if (ids.has(node.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate node id "${node.id}".` });
      }
      ids.add(node.id);
    }
    for (const edge of definition.edges) {
      if (!ids.has(edge.source)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Edge "${edge.id}" points from a missing node.` });
      }
      if (!ids.has(edge.target)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Edge "${edge.id}" points to a missing node.` });
      }
    }
  });

export const workflowWriteSchema = z.object({
  name: z.string().trim().min(1, "Workflow name is required").max(120),
  description: z.string().max(600).optional().default(""),
  status: z.enum(["draft", "active", "paused"]).optional().default("draft"),
  definition: workflowDefinitionSchema.optional(),
  templateId: z.string().max(80).optional(),
});

export const workflowPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(600).optional(),
  status: z.enum(["draft", "active", "paused"]).optional(),
  definition: workflowDefinitionSchema.optional(),
});

export const workflowRunSchema = z.object({
  definition: workflowDefinitionSchema.optional(),
  trigger: z.string().max(80).optional(),
});

export const creditConsumeSchema = z.object({
  action: z.enum(["chatbot_message", "ai_node_run", "agent_task", "ai_lead_score", "email_send", "embedding_job", "seo_audit"]),
  units: z.number().int().min(1).max(100).optional().default(1),
  metadata: z.record(z.unknown()).optional(),
});

/* ------------------------------------------------------------------ */
/* Chatbots                                                            */
/* ------------------------------------------------------------------ */

export const chatbotWriteSchema = z.object({
  name: z.string().trim().min(1, "Chatbot name is required").max(120),
  description: z.string().max(500).optional().default(""),
  systemPrompt: z.string().max(8_000).optional().default(""),
  personality: z.string().max(300).optional().default(""),
  model: z.enum(["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"]).optional().default("gpt-4o-mini"),
  temperature: z.number().min(0).max(2).optional().default(0.3),
  channels: z
    .object({
      website: z.boolean().optional().default(true),
      whatsapp: z.boolean().optional().default(false),
      telegram: z.boolean().optional().default(false),
    })
    .optional(),
  status: z.enum(["active", "draft"]).optional().default("draft"),
});

export const chatbotPatchSchema = chatbotWriteSchema.partial();

export const chatbotChatSchema = z.object({
  message: z.string().trim().min(1, "Type a message first").max(4_000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4_000) }))
    .max(20)
    .optional()
    .default([]),
  conversationId: z.string().max(80).optional().nullable(),
  /** Demo-local knowledge document names for simulated context. */
  documentNames: z.array(z.string().max(200)).max(20).optional().default([]),
  /** Only used for demo browsers where the bot lives in localStorage. */
  bot: z
    .object({
      name: z.string().max(120),
      systemPrompt: z.string().max(8_000).optional(),
      personality: z.string().max(300).optional(),
      model: z.string().max(80).optional(),
      temperature: z.number().min(0).max(2).optional(),
    })
    .optional(),
});

export const chatbotDocumentSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  sourceType: z.enum(["pdf", "docx", "txt", "url"]),
  sourceUrl: z.string().trim().max(2_000).optional(),
  content: z.string().max(500_000).optional(),
});

/* ------------------------------------------------------------------ */
/* Email campaigns                                                     */
/* ------------------------------------------------------------------ */

const campaignSequenceSchema = z.array(
  z.object({
    id: z.string().min(1).max(80),
    subject: z.string().max(200),
    delayDays: z.number().min(0).max(365),
    body: z.string().max(20_000),
  }),
).max(20);

export const campaignWriteSchema = z.object({
  name: z.string().trim().min(1, "Campaign name is required").max(160),
  subject: z.string().trim().min(1, "Subject line is required").max(200),
  type: z.enum(["broadcast", "sequence"]).optional().default("broadcast"),
  status: z.enum(["draft", "scheduled", "sending", "sent", "paused"]).optional().default("draft"),
  templateHtml: z.string().max(50_000).optional().default(""),
  audience: z.string().max(160).optional().default("All contacts"),
  sequence: campaignSequenceSchema.optional().default([]),
  sendAt: z.string().max(40).optional().nullable(),
});

export const campaignPatchSchema = campaignWriteSchema.partial();

export const campaignSendSchema = z.object({
  sendAt: z.string().max(40).optional().nullable(),
  /** Snapshot lets demo-local campaigns be validated server-side. */
  campaign: z
    .object({
      id: z.string().max(80).optional(),
      name: z.string().max(160).optional(),
      audience: z.string().max(160).optional(),
      recipients: z.number().int().min(0).optional(),
    })
    .optional(),
});

/* ------------------------------------------------------------------ */
/* CRM                                                                 */
/* ------------------------------------------------------------------ */

export const contactWriteSchema = z.object({
  name: z.string().trim().min(1, "Contact name is required").max(120),
  email: z.string().trim().email("Enter a valid email").max(200),
  company: z.string().max(160).optional().default(""),
  phone: z.string().max(60).optional().default(""),
  stage: z.enum(["new", "contacted", "qualified", "won", "lost"]).optional().default("new"),
  tags: z.array(z.string().max(40)).max(20).optional().default([]),
  notes: z.string().max(4_000).optional().default(""),
  value: z.number().min(0).max(100_000_000).optional().default(0),
  source: z.string().max(80).optional().default("Manual"),
  followUpAt: z.string().max(40).optional().nullable(),
});

export const contactPatchSchema = contactWriteSchema.partial();

export const contactScoreSchema = z.object({
  /** Snapshot for demo-local contacts that the server does not know about. */
  contact: z
    .object({
      name: z.string().max(120),
      email: z.string().max(200).optional().default(""),
      company: z.string().max(160).optional().default(""),
      value: z.number().min(0).optional().default(0),
      stage: z.enum(["new", "contacted", "qualified", "won", "lost"]).optional().default("new"),
      tags: z.array(z.string().max(40)).max(20).optional().default([]),
      notes: z.string().max(4_000).optional().default(""),
    })
    .optional(),
});

/* ------------------------------------------------------------------ */
/* Agents                                                              */
/* ------------------------------------------------------------------ */

export const agentWriteSchema = z.object({
  name: z.string().trim().min(1, "Agent name is required").max(120),
  goal: z.string().trim().min(1, "Describe what the agent should do").max(2_000),
  model: z.enum(["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"]).optional().default("gpt-4o-mini"),
  tools: z.array(z.enum(["web_search", "send_email", "check_calendar"])).max(3).optional().default([]),
  status: z.enum(["active", "paused"]).optional().default("active"),
});

export const agentPatchSchema = agentWriteSchema.partial();

export const agentRunSchema = z.object({
  input: z.string().trim().min(1, "Tell the agent what to do").max(2_000),
  /** Snapshot for demo-local agents that the server does not know about. */
  agent: z
    .object({
      name: z.string().max(120),
      goal: z.string().max(2_000),
      model: z.string().max(80).optional(),
      tools: z.array(z.enum(["web_search", "send_email", "check_calendar"])).max(3).optional(),
    })
    .optional(),
});

/* ------------------------------------------------------------------ */
/* Tools Hub                                                           */
/* ------------------------------------------------------------------ */

export const seoAuditSchema = z.object({
  url: z.string().trim().min(4, "Enter a website URL").max(2_000),
});

const emailRecipientSchema = z.object({
  email: z.string().trim().email("Enter a valid email").max(255),
  name: z.string().max(160).optional().default(""),
  company: z.string().max(160).optional().default(""),
  city: z.string().max(160).optional().default(""),
});

export const emailAccountSchema = z
  .object({
    provider: z.enum(["gmail", "brevo", "smtp"]),
    fromName: z.string().trim().min(1, "Sender name is required").max(160),
    fromEmail: z.string().trim().email("Enter a valid sender email").max(255),
    replyTo: z.string().trim().email("Enter a valid reply-to email").max(255).optional().or(z.literal("")),
    smtpHost: z.string().trim().max(255).optional().default(""),
    smtpPort: z.coerce.number().int().min(1).max(65_535).optional().default(587),
    smtpSecure: z.boolean().optional().default(false),
    smtpUser: z.string().trim().max(255).optional().default(""),
    smtpPassword: z.string().max(500).optional().default(""),
    brevoApiKey: z.string().max(500).optional().default(""),
    brevoSenderEmail: z.string().trim().email().max(255).optional().or(z.literal("")),
  })
  .superRefine((value, ctx) => {
    // Secrets may be omitted on update to keep the saved value. The API route
    // enforces that a secret exists before the account is marked connected.
    if (value.provider !== "brevo" && !value.smtpHost) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["smtpHost"], message: "SMTP host is required." });
    }
    if (value.provider !== "brevo" && !value.smtpUser) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["smtpUser"], message: "SMTP username is required." });
    }
  });

export const emailTestSchema = z.object({
  to: z.string().trim().email("Enter a valid test email").max(255).optional(),
});

export const emailSendSchema = z.object({
  subject: z.string().trim().min(1, "Subject is required").max(300),
  body: z.string().trim().min(1, "Email body is required").max(50_000),
  recipients: z.array(emailRecipientSchema).min(1, "Add at least one recipient").max(25),
  /** When true, the request only validates and renders — nothing is sent. */
  preview: z.boolean().optional().default(false),
});

/* ------------------------------------------------------------------ */
/* Integrations, billing & workspace                                   */
/* ------------------------------------------------------------------ */

export const integrationToggleSchema = z.object({
  provider: z.enum(["openai", "brevo", "google_sheets", "gmail", "slack", "stripe", "whatsapp"]),
  action: z.enum(["connect", "disconnect"]),
  accountLabel: z.string().max(160).optional().nullable(),
});

export const checkoutSchema = z.object({
  planId: z.enum(["pro", "business"]),
});

export const workspacePatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens")
    .optional(),
});

export const profilePatchSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
});

export const memberInviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email").max(200),
  role: z.enum(["admin", "member"]).optional().default("member"),
});

export const memberPatchSchema = z.object({
  role: z.enum(["owner", "admin", "member"]),
});

/* ------------------------------------------------------------------ */
/* Authentication                                                      */
/* ------------------------------------------------------------------ */

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  next: z.string().max(255).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(1, "Enter your password").max(200),
  next: z.string().max(255).optional(),
});

export const magicLinkSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(200),
  next: z.string().max(255).optional(),
});

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid request body";
}
