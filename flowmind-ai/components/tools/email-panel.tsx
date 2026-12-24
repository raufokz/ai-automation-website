"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  Send,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocalTime } from "@/components/tools/local-time";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  OUTREACH_SAMPLE,
  OUTREACH_SAMPLE_RECIPIENT,
  parseRecipients,
  renderSubject,
  renderTemplate,
} from "@/lib/templating";
import type { EmailAccountSummary, EmailProvider, OutreachSendSummary } from "@/lib/tools";

interface EmailPanelProps {
  demo: boolean;
  role: string;
  planName: string;
  emailLimit: number | null;
  emailUsage: number;
  account: EmailAccountSummary | null;
  encryptionReady: boolean;
  outreach: OutreachSendSummary[];
}

interface SendResultRow {
  email: string;
  status: "sent" | "failed";
  error?: string;
  providerMessageId?: string | null;
}

const PROVIDER_LABEL: Record<EmailProvider, string> = {
  gmail: "Gmail SMTP",
  brevo: "Brevo API",
  smtp: "Custom SMTP",
};

export function EmailPanel({
  demo,
  role,
  planName,
  emailLimit,
  emailUsage,
  account: initialAccount,
  encryptionReady,
  outreach,
}: EmailPanelProps) {
  const router = useRouter();
  const canEdit = role === "owner" || role === "admin";

  const [account, setAccount] = useState<EmailAccountSummary | null>(initialAccount);
  const [provider, setProvider] = useState<EmailProvider>(initialAccount?.provider ?? "gmail");
  const [fromName, setFromName] = useState(initialAccount?.fromName ?? "");
  const [fromEmail, setFromEmail] = useState(initialAccount?.fromEmail ?? "");
  const [replyTo, setReplyTo] = useState(initialAccount?.replyTo ?? "");
  const [smtpHost, setSmtpHost] = useState(initialAccount?.smtpHost ?? "smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(String(initialAccount?.smtpPort ?? 587));
  const [smtpSecure, setSmtpSecure] = useState(initialAccount?.smtpSecure ?? false);
  const [smtpUser, setSmtpUser] = useState(initialAccount?.smtpUser ?? "");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [brevoApiKey, setBrevoApiKey] = useState("");
  const [brevoSenderEmail, setBrevoSenderEmail] = useState(initialAccount?.brevoSenderEmail ?? "");

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [recipientsRaw, setRecipientsRaw] = useState("");
  const [subject, setSubject] = useState("Quick question about {{company}}");
  const [body, setBody] = useState(OUTREACH_SAMPLE);
  const [sending, setSending] = useState(false);
  const [sendResults, setSendResults] = useState<SendResultRow[] | null>(null);

  useEffect(() => {
    setAccount(initialAccount);
  }, [initialAccount]);

  const recipients = useMemo(() => parseRecipients(recipientsRaw), [recipientsRaw]);
  const previewRecipient = recipients[0] ?? OUTREACH_SAMPLE_RECIPIENT;
  const previewSubject = renderSubject(subject || "Subject preview", previewRecipient);
  const previewBody = renderTemplate(body, previewRecipient);

  const usagePct = emailLimit ? Math.min(100, Math.round((emailUsage / emailLimit) * 100)) : 0;
  const remaining = emailLimit === null ? null : Math.max(0, emailLimit - emailUsage);

  function applyProvider(next: EmailProvider) {
    setProvider(next);
    if (next === "gmail") {
      setSmtpHost("smtp.gmail.com");
      setSmtpPort("587");
      setSmtpSecure(false);
      if (!smtpUser) setSmtpUser(fromEmail);
    }
    if (next === "brevo" && !brevoSenderEmail) {
      setBrevoSenderEmail(fromEmail);
    }
  }

  async function saveAccount(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/tools/email/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          fromName,
          fromEmail,
          replyTo,
          smtpHost,
          smtpPort: Number(smtpPort) || 587,
          smtpSecure,
          smtpUser,
          smtpPassword,
          brevoApiKey,
          brevoSenderEmail,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.message ?? "Could not save the sender account.");
        return;
      }
      setAccount(data.account as EmailAccountSummary);
      setSmtpPassword("");
      setBrevoApiKey("");
      toast.success("Sender account saved.");
      router.refresh();
    } catch {
      toast.error("Network error — could not save the sender account.");
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    try {
      const response = await fetch("/api/tools/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.message ?? "The test email failed.");
        return;
      }
      toast.success(`Test email sent to ${data.to}.`);
      router.refresh();
    } catch {
      toast.error("Network error — could not send the test email.");
    } finally {
      setTesting(false);
    }
  }

  async function sendOutreach() {
    if (recipients.length === 0) {
      toast.error("Add at least one valid recipient.");
      return;
    }
    if (!account) {
      toast.error("Save a sender account first.");
      return;
    }
    if (!window.confirm(`Send ${recipients.length} email${recipients.length === 1 ? "" : "s"} now?`)) {
      return;
    }

    setSending(true);
    setSendResults(null);
    try {
      const response = await fetch("/api/tools/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body, recipients }),
      });
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.message ?? "The send failed.");
        return;
      }
      setSendResults(data.results as SendResultRow[]);
      if (data.sent > 0) toast.success(`Delivered ${data.sent} of ${data.sent + data.failed}.`);
      if (data.failed > 0) toast.warning(`${data.failed} message(s) failed — see the results below.`);
      router.refresh();
    } catch {
      toast.error("Network error — could not run the send.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-[#187adc]" /> Sender account
                </CardTitle>
                <CardDescription className="mt-1">
                  Send through your own identity. Credentials are encrypted before storage and never
                  returned to the browser.
                </CardDescription>
              </div>
              {account ? (
                <Badge variant={account.status === "connected" ? "success" : account.status === "error" ? "destructive" : "secondary"}>
                  {account.status === "connected" ? "Connected" : account.status === "error" ? "Error" : "Not tested"}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {!canEdit ? (
              <p className="text-xs text-muted-foreground">
                Only workspace owners and admins can change the sender. You can still compose below.
              </p>
            ) : (
              <form onSubmit={saveAccount} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Provider</Label>
                    <Select value={provider} onValueChange={(value) => applyProvider(value as EmailProvider)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gmail">Gmail SMTP</SelectItem>
                        <SelectItem value="brevo">Brevo API</SelectItem>
                        <SelectItem value="smtp">Custom SMTP</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>From name</Label>
                    <Input value={fromName} onChange={(event) => setFromName(event.target.value)} placeholder="Abdur Rauf" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>From email</Label>
                    <Input
                      value={fromEmail}
                      onChange={(event) => {
                        setFromEmail(event.target.value);
                        if (!smtpUser) setSmtpUser(event.target.value);
                      }}
                      placeholder="you@gmail.com"
                      type="email"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Reply-to</Label>
                    <Input value={replyTo} onChange={(event) => setReplyTo(event.target.value)} placeholder="you@gmail.com" type="email" />
                  </div>
                </div>

                {provider === "brevo" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Brevo API key</Label>
                      <Input
                        value={brevoApiKey}
                        onChange={(event) => setBrevoApiKey(event.target.value)}
                        placeholder={account?.hasBrevoApiKey ? "Saved — leave blank to keep" : "xkeysib-…"}
                        type="password"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Verified sender email</Label>
                      <Input
                        value={brevoSenderEmail}
                        onChange={(event) => setBrevoSenderEmail(event.target.value)}
                        placeholder="hello@your-domain.com"
                        type="email"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-[1fr_120px_140px]">
                      <div className="space-y-1.5">
                        <Label>SMTP host</Label>
                        <Input value={smtpHost} onChange={(event) => setSmtpHost(event.target.value)} placeholder="smtp.gmail.com" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Port</Label>
                        <Input value={smtpPort} onChange={(event) => setSmtpPort(event.target.value)} inputMode="numeric" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Encryption</Label>
                        <div className="flex h-10 items-center gap-2 rounded-lg border border-black/[0.08] bg-white px-3">
                          <Switch checked={smtpSecure} onCheckedChange={setSmtpSecure} />
                          <span className="text-xs text-muted-foreground">{smtpSecure ? "SSL (465)" : "TLS (587)"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>SMTP username</Label>
                        <Input value={smtpUser} onChange={(event) => setSmtpUser(event.target.value)} placeholder="you@gmail.com" autoComplete="username" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>App password</Label>
                        <Input
                          value={smtpPassword}
                          onChange={(event) => setSmtpPassword(event.target.value)}
                          placeholder={account?.hasSmtpPassword ? "Saved — leave blank to keep" : "16-character app password"}
                          type="password"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    {saving ? "Saving…" : "Save sender"}
                  </Button>
                  <Button type="button" variant="outline" onClick={sendTest} disabled={testing || !account}>
                    {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                    {testing ? "Sending…" : "Send test email"}
                  </Button>
                  {!encryptionReady ? (
                    <span className="text-[11px] text-amber-300/90">
                      Set TOOLS_ENCRYPTION_KEY before production.
                    </span>
                  ) : null}
                </div>

                {account?.lastError ? (
                  <div className="flex items-start gap-2 rounded-lg border border-red-400/20 bg-red-500/[0.06] p-2.5 text-[11px] text-red-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-words">{account.lastError}</span>
                  </div>
                ) : null}
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Send className="h-4 w-4 text-[#187adc]" /> Compose outreach
                </CardTitle>
                <CardDescription className="mt-1">
                  One email per line: <span className="text-foreground/80">Name, Company, email@domain.com</span>{" "}
                  or <span className="text-foreground/80">Name &lt;email@domain.com&gt;</span>.
                </CardDescription>
              </div>
              <Badge variant="secondary">{recipients.length} recipient{recipients.length === 1 ? "" : "s"}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Recipients</Label>
              <Textarea
                value={recipientsRaw}
                onChange={(event) => setRecipientsRaw(event.target.value)}
                placeholder={"Jordan Blake, Blake Realty, jordan@blakerealty.com\nSofia Reyes <sofia@example.com>"}
                className="min-h-[96px] font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Subject</Label>
              <Input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Quick question" />
            </div>

            <div className="space-y-1.5">
              <Label>Message</Label>
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                className="min-h-[220px] font-mono text-xs leading-relaxed"
              />
              <p className="text-[11px] text-muted-foreground">
                Supports spintax <code className="text-foreground/70">{"{Hi|Hello}"}</code> and merge tags{" "}
                <code className="text-foreground/70">{"{{name}}"}</code>,{" "}
                <code className="text-foreground/70">{"{{company}}"}</code>,{" "}
                <code className="text-foreground/70">{"{{city}}"}</code>.
              </p>
            </div>

            <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
              <p className="mb-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                Preview — {previewRecipient.email}
              </p>
              <p className="text-xs font-medium">{previewSubject}</p>
              <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{previewBody}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={sendOutreach} disabled={sending || demo || !account || recipients.length === 0}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Sending…" : `Send ${recipients.length || ""} email${recipients.length === 1 ? "" : "s"}`}
              </Button>
              <span className="text-[11px] text-muted-foreground">
                Up to 25 per batch. Provider rate limits still apply.
              </span>
            </div>

            {demo ? (
              <p className="rounded-lg border border-amber-400/20 bg-amber-500/[0.06] p-2.5 text-[11px] text-amber-700">
                Demo workspace — connect a database and save a sender to deliver real email.
              </p>
            ) : null}

            {sendResults ? (
              <div className="space-y-1.5 rounded-xl border border-black/[0.06] p-3">
                <p className="text-xs font-medium">Latest send</p>
                {sendResults.map((result) => (
                  <div key={result.email} className="flex items-start gap-2 text-[11px]">
                    {result.status === "sent" ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground/80">{result.email}</span>
                      {result.error ? <span className="block break-words text-red-300/80">{result.error}</span> : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-5">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Monthly send usage</CardTitle>
            <CardDescription>{planName} plan</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-end justify-between">
              <span className="text-2xl font-semibold tabular-nums">{emailUsage.toLocaleString("en-US")}</span>
              <span className="text-xs text-muted-foreground">
                of {emailLimit === null ? "unlimited" : emailLimit.toLocaleString("en-US")}
              </span>
            </div>
            <Progress value={emailLimit === null ? 18 : usagePct} className="h-1.5" />
            <p className="text-[11px] text-muted-foreground">
              {remaining === null
                ? "No monthly cap on your plan. Your provider still enforces daily limits."
                : `${remaining.toLocaleString("en-US")} emails left this month.`}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Gmail allows roughly 500 recipients/day. Brevo depends on your plan.
            </p>
          </CardContent>
        </Card>

        <Card className="border-[#3f7bf7]/15 bg-indigo-500/[0.04]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#187adc]" /> Gmail setup
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted-foreground">
            <p>1. Turn on 2-Step Verification in your Google Account.</p>
            <p>2. Open App passwords and create one named “AI Automation”.</p>
            <p>3. Paste the 16-character password above — never your normal password.</p>
            <a
              href="https://myaccount.google.com/apppasswords"
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-[#187adc] hover:text-[#187adc]"
            >
              Open Google App passwords <ExternalLink className="h-3 w-3" />
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-[#187adc]" /> Recent sends
            </CardTitle>
          </CardHeader>
          <CardContent>
            {outreach.length === 0 ? (
              <p className="text-xs text-muted-foreground">No outreach sent yet.</p>
            ) : (
              <div className="space-y-2">
                {outreach.map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2 rounded-lg border border-black/[0.05] p-2">
                    {entry.status === "sent" ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium">{entry.recipientName || entry.recipient}</p>
                      <p className="truncate text-[10px] text-muted-foreground">{entry.subject}</p>
                      <p className={cn("truncate text-[10px]", entry.status === "failed" ? "text-red-300/80" : "text-muted-foreground/70")}>
                        {entry.status === "failed" && entry.error
                          ? entry.error
                          : <LocalTime value={entry.sentAt} />}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
