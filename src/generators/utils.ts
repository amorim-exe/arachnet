// Helper to get connected nodes
export function getConnectedNodes(nodeId: string, edges: any[], nodes: any[], type?: string) {
  const connectedIds = edges
    .filter(e => e.source === nodeId || e.target === nodeId)
    .map(e => e.source === nodeId ? e.target : e.source);

  const connected = nodes.filter(n => connectedIds.includes(n.id));
  return type ? connected.filter(n => n.type === type) : connected;
}

function words(value: string): string[] {
  return String(value || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
}

/** "user profile" -> "UserProfile". Always a valid JS identifier. */
export function pascalCase(value: string, fallback = "Item"): string {
  const result = words(value).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  if (!result) return fallback;
  return /^[0-9]/.test(result) ? `_${result}` : result;
}

/** "User Profile" -> "userProfile". */
export function camelCase(value: string, fallback = "item"): string {
  const p = pascalCase(value, "");
  return p ? p.charAt(0).toLowerCase() + p.slice(1) : fallback;
}

/** "UserProfile" -> "user-profile". Safe as a file name. */
export function kebabCase(value: string, fallback = "item"): string {
  const result = words(value).map(w => w.toLowerCase()).join("-");
  return result || fallback;
}

/** Very small English pluralizer, good enough for resource paths. */
export function plural(value: string): string {
  if (/[^aeiou]y$/i.test(value)) return value.slice(0, -1) + "ies";
  if (/(s|x|z|ch|sh)$/i.test(value)) return value + "es";
  return value + "s";
}

/** Normalizes a path to start with "/" and use Express-style ":param" segments. */
export function normalizePath(path: string): string {
  const p = String(path || "/").trim().replace(/\{([^}]+)\}/g, ":$1");
  return p.startsWith("/") ? p : `/${p}`;
}

/** Converts "/users/:id" to OpenAPI style "/users/{id}". */
export function toOpenApiPath(path: string): string {
  return normalizePath(path).replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

/** Escapes a value for use inside a single-quoted JS string literal. */
export function jsString(value: string): string {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r?\n/g, " ");
}
