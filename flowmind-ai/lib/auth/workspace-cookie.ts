import "server-only";

import { cookies } from "next/headers";
import { WORKSPACE_COOKIE } from "./cookie";

export async function selectWorkspace(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: 365 * 86_400,
  });
}
