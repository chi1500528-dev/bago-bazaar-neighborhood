/** The three separate parts of the app. Each has its own navigation. */
export type Workspace = "market" | "shop" | "admin";

/**
 * Workspaces an account may be offered. Marketplace is open to everyone; My Shop needs the
 * merchant role and Admin the admin role. This only decides which links are shown — pages and
 * database rules check access again on their own.
 */
export function availableWorkspaces(roles: readonly string[]): Workspace[] {
  return [
    "market",
    ...(roles.includes("merchant") ? (["shop"] as const) : []),
    ...(roles.includes("admin") ? (["admin"] as const) : []),
  ];
}

export const isShopPath = (path: string) => /^\/merchant(\/|$)/.test(path);
export const isAdminPath = (path: string) => /^\/admin(\/|$)/.test(path);

/** Which workspace's navigation a page shows. Without the role, shopping navigation stays. */
export function workspaceForPath(path: string, roles: readonly string[]): Workspace {
  const allowed = availableWorkspaces(roles);
  if (isShopPath(path) && allowed.includes("shop")) return "shop";
  if (isAdminPath(path) && allowed.includes("admin")) return "admin";
  return "market";
}

/** Account stays inside the workspace it was opened from; only the switcher changes workspace. */
export function accountPath(workspace: Workspace) {
  return workspace === "shop"
    ? ("/merchant/account" as const)
    : workspace === "admin"
      ? ("/admin/account" as const)
      : ("/account" as const);
}
