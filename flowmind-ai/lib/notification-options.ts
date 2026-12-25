/** Email notifications a workspace can switch on or off, with their defaults. */
export const NOTIFICATION_DEFAULTS = {
  workflow_failures: true,
  credits: true,
  campaign_reports: true,
  agent_tasks: false,
  weekly_digest: false,
} as const;

export type NotificationKey = keyof typeof NOTIFICATION_DEFAULTS;
