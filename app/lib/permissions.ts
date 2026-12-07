export const ROLES = ["admin", "inspector", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "read_workspace",
  "write_inspections",
  "import_data",
  "write_monitoring",
  "review_alerts",
  "manage_work_programs",
  "manage_users",
  "view_system_health",
  "manage_assets",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  admin: PERMISSIONS,
  inspector: ["read_workspace", "write_inspections", "import_data", "write_monitoring", "review_alerts", "manage_work_programs"],
  viewer: ["read_workspace"],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
export function rolesForPermission(permission: Permission): Role[] {
  return ROLES.filter(role => hasPermission(role, permission));
}
export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}


/**
 * Page access is separate from API access: these rules control what appears in
 * the workspace navigation. API handlers still enforce permissions server-side.
 */
export const PAGE_PERMISSIONS: Readonly<Record<string, Permission>> = {
  "Dashboard": "read_workspace",
  "Assessment": "read_workspace",
  "Asset evaluation": "read_workspace",
  "Asset register": "read_workspace",
  "Inspection records": "read_workspace",
  "Corrosion Mitigation and Monitoring": "read_workspace",
  "Production data": "read_workspace",
  "Asset condition": "read_workspace",
  "Alerts": "read_workspace",
  "Asset detail": "read_workspace",
  "Data integration": "import_data",
  "Reports": "review_alerts",
  "Work programs": "manage_work_programs",
  "User management": "manage_users",
};

export const ACTION_PERMISSIONS: Readonly<Record<string, Permission>> = {
  "import_pipeline_inspections": "import_data",
  "create_monitoring_record": "write_monitoring",
  "delete_monitoring_record": "write_monitoring",
  "manage_users": "manage_users",
  "view_system_health": "view_system_health",
  "create_asset": "manage_assets",
  "update_asset": "manage_assets",
  "review_alert": "review_alerts",
  "export_reports": "review_alerts",
  "save_reports_pdf": "review_alerts",
};

export function canAccessPage(role: Role, page: string): boolean {
  const permission = PAGE_PERMISSIONS[page];
  return permission !== undefined && hasPermission(role, permission);
}

export function canPerformAction(role: Role, action: string): boolean {
  const permission = ACTION_PERMISSIONS[action];
  return permission !== undefined && hasPermission(role, permission);
}

/**
 * Every authenticated page defaults to read_workspace. Account administration
 * is the only currently privileged route subtree.
 */
export function routePermission(pathname: string): Permission {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "manage_users";
  return "read_workspace";
}
