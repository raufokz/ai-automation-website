"use client";

import {
  ArrowRight,
  Copy,
  GitBranch,
  Settings2,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { findNodeDefinition, KIND_STYLES } from "@/lib/workflow-catalog";
import type { FlowNodeData } from "./flow-node";
import type { WorkflowStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SettingsNode {
  id: string;
  data: FlowNodeData;
}

const SHEET_SCRIPT = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var file = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = file.getSheetByName(data.sheet) || file.insertSheet(data.sheet || "Sheet1");
  var keys = Object.keys(data.row);
  if (sheet.getLastRow() === 0) sheet.appendRow(keys);
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var line = head.map(function (name) { return data.row[name] === undefined ? "" : String(data.row[name]); });
  var found = -1;
  if (data.operation === "update" && data.row.email) {
    var column = head.indexOf("email");
    var values = sheet.getDataRange().getValues();
    for (var i = 1; i < values.length; i++) if (values[i][column] === data.row.email) found = i + 1;
  }
  if (found > 0) sheet.getRange(found, 1, 1, line.length).setValues([line]);
  else sheet.appendRow(line);
  return ContentService.createTextOutput("ok");
}`;

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint ? <p className="text-[9px] leading-relaxed text-muted-foreground/70">{hint}</p> : null}
    </div>
  );
}

/** The secret URL that starts this workflow from outside. */
function TriggerUrl({
  workflowId,
  demo,
  active,
  subtype,
  secret,
  onSecret,
}: {
  workflowId: string | null;
  demo: boolean;
  active: boolean;
  subtype: string;
  secret: string;
  onSecret: (secret: string) => void;
}) {
  const box = "rounded-lg border border-sky-400/15 bg-sky-500/[0.05] p-2.5 text-[9px] leading-relaxed text-muted-foreground";
  if (demo) return <div className={box}>A live trigger URL is available once a database is connected.</div>;
  if (!workflowId) return <div className={box}>Save the workflow once to get its trigger URL.</div>;

  const generate = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    onSecret(Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""));
  };
  const url = secret ? `${window.location.origin}/api/hooks/${workflowId}?token=${secret}` : "";
  const snippet = subtype === "form_submit" ? `<form method="post" action="${url}">` : url;

  return (
    <div className={cn(box, "space-y-2")}>
      {secret ? (
        <>
          <p className="break-all font-mono text-[9px] text-[#1f2a47]">{snippet}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                navigator.clipboard
                  .writeText(snippet)
                  .then(() => toast.success("Copied"))
                  .catch(() => toast.error("Copy failed, select the text instead"))
              }
            >
              <Copy className="h-3 w-3" /> Copy
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={generate}>
              New secret
            </Button>
          </div>
          <p>
            Save the workflow{active ? "" : " and set its status to Active"} before using this. Fields you send are
            available as {"{{trigger.body.name}}"} or {"{{email}}"}.
          </p>
        </>
      ) : (
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={generate}>
          Generate trigger URL
        </Button>
      )}
    </div>
  );
}

export function NodeSettings({
  node,
  workflowId,
  demo,
  workflow: workflowMeta,
  nodeCount,
  aiNodeCount,
  onUpdateNode,
  onDeleteNode,
  onWorkflowChange,
  onClose,
}: {
  node: SettingsNode | null;
  workflowId: string | null;
  demo: boolean;
  workflow: { name: string; description: string; status: WorkflowStatus };
  nodeCount: number;
  aiNodeCount: number;
  onUpdateNode: (id: string, data: FlowNodeData) => void;
  onDeleteNode: (id: string) => void;
  onWorkflowChange: (patch: Partial<{ name: string; description: string; status: WorkflowStatus }>) => void;
  onClose: () => void;
}) {
  if (!node) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-black/[0.06] p-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-3.5 w-3.5 text-[#187adc]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Workflow settings
            </span>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-3 scrollbar-thin">
          <Field label="Workflow name">
            <Input
              value={workflowMeta.name}
              onChange={(event) => onWorkflowChange({ name: event.target.value })}
              className="h-9 text-xs"
            />
          </Field>
          <Field label="Description" hint="Shown on the workflow list and in run history.">
            <Textarea
              value={workflowMeta.description}
              onChange={(event) => onWorkflowChange({ description: event.target.value })}
              rows={3}
              className="text-xs"
            />
          </Field>
          <Field label="Status">
            <Select
              value={workflowMeta.status}
              onValueChange={(value) => onWorkflowChange({ status: value as WorkflowStatus })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft — not running</SelectItem>
                <SelectItem value="active">Active — runs on triggers</SelectItem>
                <SelectItem value="paused">Paused — keep data, stop runs</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Separator />

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Summary</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-black/[0.06] bg-[#fbfbfc] p-2.5">
                <p className="text-lg font-semibold">{nodeCount}</p>
                <p className="text-[9px] text-muted-foreground">total nodes</p>
              </div>
              <div className="rounded-lg border border-black/[0.06] bg-[#fbfbfc] p-2.5">
                <p className="text-lg font-semibold text-[#5f5fd0]">{aiNodeCount}</p>
                <p className="text-[9px] text-muted-foreground">AI nodes</p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between rounded-lg border border-violet-400/15 bg-violet-500/[0.06] p-2.5 text-[10px]">
              <span className="flex items-center gap-1.5 text-[#5f5fd0]">
                <Zap className="h-3 w-3" /> Cost per run
              </span>
              <span className="font-semibold">{aiNodeCount * 5} credits</span>
            </div>
          </div>

          <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium">
              <GitBranch className="h-3 w-3 text-[#187adc]" /> Builder tips
            </p>
            <ul className="mt-2 space-y-1 text-[9px] leading-relaxed text-muted-foreground">
              <li>• Drag nodes from the left palette onto the canvas.</li>
              <li>• Connect nodes by dragging from a right handle to a left handle.</li>
              <li>• Condition nodes have Yes / No outputs.</li>
              <li>• Every AI node costs 5 credits when the workflow runs.</li>
              <li>• Save before running to persist your definition.</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  const definition = findNodeDefinition(node.data.subtype);
  const kind = KIND_STYLES[node.data.kind] ?? KIND_STYLES.action;
  const Icon = definition.icon;

  const update = (patch: Partial<FlowNodeData>, configPatch: Record<string, string | number | boolean> = {}) => {
    onUpdateNode(node.id, {
      ...node.data,
      ...patch,
      config: { ...node.data.config, ...configPatch },
    });
  };

  const config = node.data.config;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-black/[0.06] p-3">
        <div className="flex items-center gap-2">
          <span className={cn("grid h-6 w-6 place-items-center rounded-md border", kind.border, kind.bg, kind.text)}>
            <Icon className="h-3 w-3" />
          </span>
          <div>
            <p className="text-[11px] font-semibold">{node.data.label}</p>
            <p className="text-[9px] uppercase tracking-wider text-muted-foreground">
              {kind.label} · {definition.label}
            </p>
          </div>
        </div>
        <button onClick={onClose} className="text-[10px] text-muted-foreground hover:text-[#1f2a47]">
          Done
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 scrollbar-thin">
        <Field label="Display name">
          <Input value={node.data.label} onChange={(event) => update({ label: event.target.value })} className="h-9 text-xs" />
        </Field>

        {node.data.subtype === "webhook" && (
          <>
            <Field label="Method">
              <Select value={String(config.method ?? "POST")} onValueChange={(value) => update({}, { method: value })}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["GET", "POST", "PUT", "PATCH"].map((method) => (
                    <SelectItem key={method} value={method}>
                      {method}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </>
        )}

        {["webhook", "form_submit", "email_received"].includes(node.data.subtype) && (
          <TriggerUrl
            workflowId={workflowId}
            demo={demo}
            active={workflowMeta.status === "active"}
            subtype={node.data.subtype}
            secret={String(config.secret ?? "")}
            onSecret={(secret) => update({}, { secret })}
          />
        )}

        {node.data.subtype === "schedule" && (
          <>
            <Field label="Cron expression" hint="Standard 5-field cron. Example: 0 9 * * 1 = Mondays at 09:00.">
              <Input value={String(config.cron ?? "")} onChange={(event) => update({}, { cron: event.target.value })} className="h-9 font-mono text-xs" />
            </Field>
            <Field label="Timezone" hint="For example Asia/Karachi. Runs while the workflow is Active and the scheduler calls /api/cron/workflows.">
              <Input value={String(config.timezone ?? "UTC")} onChange={(event) => update({}, { timezone: event.target.value })} className="h-9 text-xs" />
            </Field>
          </>
        )}

        {node.data.subtype === "form_submit" && (
          <Field label="Form">
            <Input value={String(config.form ?? "")} onChange={(event) => update({}, { form: event.target.value })} className="h-9 text-xs" />
          </Field>
        )}

        {node.data.subtype === "email_received" && (
          <Field label="Inbox" hint="Point your inbound-email service at the URL above; mailboxes are not polled.">
            <Input value={String(config.inbox ?? "")} onChange={(event) => update({}, { inbox: event.target.value })} className="h-9 text-xs" />
          </Field>
        )}

        {node.data.subtype === "send_email" && (
          <>
            <Field label="Subject">
              <Input value={String(config.template ?? "")} onChange={(event) => update({}, { template: event.target.value })} className="h-9 text-xs" />
            </Field>
            <Field label="Message" hint="Plain text. Merge tags such as {{contact.name}} or {{ai.output}} work here.">
              <Textarea value={String(config.message ?? "")} onChange={(event) => update({}, { message: event.target.value })} rows={4} className="text-xs" />
            </Field>
            <Field label="To" hint="Use merge tags such as {{contact.email}}.">
              <Input value={String(config.to ?? "")} onChange={(event) => update({}, { to: event.target.value })} className="h-9 text-xs" />
            </Field>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Sent from the account saved under Tools Hub → Email, or the server&apos;s SMTP account.
            </p>
          </>
        )}

        {node.data.subtype === "slack_message" && (
          <>
            <Field label="Incoming webhook URL" hint="Free in Slack: Apps → Incoming Webhooks → Add to channel.">
              <Input value={String(config.webhookUrl ?? "")} onChange={(event) => update({}, { webhookUrl: event.target.value })} placeholder="https://hooks.slack.com/services/..." className="h-9 font-mono text-[10px]" />
            </Field>
            <Field label="Message" hint="Merge tags such as {{contact.email}} work here.">
              <Textarea value={String(config.message ?? "")} onChange={(event) => update({}, { message: event.target.value })} rows={3} className="text-xs" />
            </Field>
          </>
        )}

        {node.data.subtype === "create_task" && (
          <>
            <Field label="Task title">
              <Input value={String(config.title ?? "")} onChange={(event) => update({}, { title: event.target.value })} className="h-9 text-xs" />
            </Field>
            <Field label="Details">
              <Textarea value={String(config.description ?? "")} onChange={(event) => update({}, { description: event.target.value })} rows={3} className="text-xs" />
            </Field>
          </>
        )}

        {node.data.subtype === "google_sheet" && (
          <>
            <Field label="Apps Script web app URL" hint="In your sheet: Extensions → Apps Script, paste the code below, Deploy → Web app → access: Anyone, then paste the URL here.">
              <Input value={String(config.scriptUrl ?? "")} onChange={(event) => update({}, { scriptUrl: event.target.value })} placeholder="https://script.google.com/macros/s/.../exec" className="h-9 font-mono text-[10px]" />
            </Field>
            <pre className="max-h-40 overflow-auto rounded-lg border border-black/[0.06] bg-black/[0.03] p-2 text-[9px] leading-relaxed">{SHEET_SCRIPT}</pre>
            <Field label="Spreadsheet">
              <Input value={String(config.spreadsheet ?? "")} onChange={(event) => update({}, { spreadsheet: event.target.value })} className="h-9 text-xs" />
            </Field>
            <Field label="Sheet / tab">
              <Input value={String(config.sheet ?? "")} onChange={(event) => update({}, { sheet: event.target.value })} className="h-9 text-xs" />
            </Field>
            <Field label="Operation">
              <Select value={String(config.operation ?? "append")} onValueChange={(value) => update({}, { operation: value })}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="append">Append a row</SelectItem>
                  <SelectItem value="update">Update matching row</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </>
        )}

        {node.data.subtype === "crm_contact" && (
          <>
            <Field label="Pipeline stage">
              <Select value={String(config.pipeline ?? "New")} onValueChange={(value) => update({}, { pipeline: value })}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["New", "Contacted", "Qualified", "Won"].map((stage) => (
                    <SelectItem key={stage} value={stage}>
                      {stage}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Contact email">
              <Input value={String(config.email ?? "")} onChange={(event) => update({}, { email: event.target.value })} className="h-9 text-xs" />
            </Field>
            <Field label="Owner">
              <Input value={String(config.owner ?? "")} onChange={(event) => update({}, { owner: event.target.value })} className="h-9 text-xs" />
            </Field>
          </>
        )}

        {node.data.subtype === "http_request" && (
          <>
            <div className="grid grid-cols-[90px_1fr] gap-2">
              <Field label="Method">
                <Select value={String(config.method ?? "POST")} onValueChange={(value) => update({}, { method: value })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["GET", "POST", "PUT", "PATCH", "DELETE"].map((method) => (
                      <SelectItem key={method} value={method}>
                        {method}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="URL">
                <Input value={String(config.url ?? "")} onChange={(event) => update({}, { url: event.target.value })} className="h-9 font-mono text-[10px]" />
              </Field>
            </div>
            <Field label="Body (JSON)" hint="Use merge tags to inject data from previous steps.">
              <Textarea
                value={String(config.body ?? "{}")}
                onChange={(event) => update({}, { body: event.target.value })}
                rows={4}
                className="font-mono text-[10px]"
              />
            </Field>
          </>
        )}

        {node.data.subtype === "gpt_prompt" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Model">
                <Select value={String(config.model ?? "auto")} onValueChange={(value) => update({}, { model: value })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automatic (free)</SelectItem>
                    <SelectItem value="gpt-4o-mini">gpt-4o-mini</SelectItem>
                    <SelectItem value="gpt-4o">gpt-4o</SelectItem>
                    <SelectItem value="gpt-4.1-mini">gpt-4.1-mini</SelectItem>
                    <SelectItem value="gpt-4.1">gpt-4.1</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Temperature">
                <Input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={Number(config.temperature ?? 0.3)}
                  onChange={(event) => update({}, { temperature: Number(event.target.value) })}
                  className="h-9 text-xs"
                />
              </Field>
            </div>
            <Field label="Prompt" hint="Reference upstream data with {{trigger.body}}, {{contact.email}} or {{ai.output}}.">
              <Textarea
                value={String(config.prompt ?? "")}
                onChange={(event) => update({}, { prompt: event.target.value })}
                rows={7}
                className="text-xs leading-relaxed"
              />
            </Field>
            <Field label="Output variable">
              <Input value={String(config.outputVariable ?? "ai.result")} onChange={(event) => update({}, { outputVariable: event.target.value })} className="h-9 font-mono text-xs" />
            </Field>
            <div className="flex items-center justify-between rounded-lg border border-violet-400/20 bg-violet-500/[0.07] px-3 py-2">
              <span className="text-[10px] text-[#5f5fd0]">Cost per run</span>
              <Badge variant="violet">5 credits</Badge>
            </div>
          </>
        )}

        {node.data.subtype === "branch" && (
          <>
            <Field label="Field to evaluate">
              <Input value={String(config.field ?? "")} onChange={(event) => update({}, { field: event.target.value })} className="h-9 font-mono text-xs" />
            </Field>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <Field label="Operator">
                <Select value={String(config.operator ?? ">=")} onValueChange={(value) => update({}, { operator: value })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["=", "!=", ">", ">=", "<", "<=", "contains"].map((operator) => (
                      <SelectItem key={operator} value={operator}>
                        {operator}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Value">
                <Input value={String(config.value ?? "")} onChange={(event) => update({}, { value: event.target.value })} className="h-9 text-xs" />
              </Field>
            </div>
            <div className="rounded-lg border border-amber-400/15 bg-amber-500/[0.05] p-2.5 text-[9px] leading-relaxed text-muted-foreground">
              Connect the green handle for <span className="text-emerald-600">Yes</span> and the red handle for{" "}
              <span className="text-red-300">No</span>.
            </div>
          </>
        )}

        {node.data.subtype === "wait" && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Amount">
              <Input
                type="number"
                min={0}
                value={String(config.amount ?? "1")}
                onChange={(event) => update({}, { amount: event.target.value })}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Unit">
              <Select value={String(config.unit ?? "hours")} onValueChange={(value) => update({}, { unit: value })}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="minutes">Minutes</SelectItem>
                  <SelectItem value="hours">Hours</SelectItem>
                  <SelectItem value="days">Days</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}

        {node.data.subtype === "for_each" && (
          <>
            <Field label="Items to loop over">
              <Input value={String(config.items ?? "")} onChange={(event) => update({}, { items: event.target.value })} className="h-9 font-mono text-xs" />
            </Field>
            <Field label="Max iterations" hint="Safety limit to prevent runaway loops.">
              <Input
                type="number"
                value={String(config.maxIterations ?? "50")}
                onChange={(event) => update({}, { maxIterations: event.target.value })}
                className="h-9 text-xs"
              />
            </Field>
          </>
        )}
      </div>

      <div className="border-t border-black/[0.06] p-3">
        <Button
          variant="outline"
          size="sm"
          className="w-full border-red-400/20 text-red-300 hover:bg-red-500/10 hover:text-red-200"
          onClick={() => onDeleteNode(node.id)}
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete node
        </Button>
      </div>
    </div>
  );
}
