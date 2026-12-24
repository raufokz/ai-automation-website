/**
 * Session cookie name, shared by the Edge middleware and the server session
 * helpers. Kept dependency-free so the Edge runtime can import it.
 */
export const SESSION_COOKIE = "ai-automation_session";

/** Which of the user's workspaces the dashboard shows. Membership is re-checked on every request. */
export const WORKSPACE_COOKIE = "ai-automation_workspace";
