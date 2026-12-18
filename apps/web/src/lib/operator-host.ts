const OPERATOR_SUBDOMAIN = (
  process.env.NEXT_PUBLIC_OPERATOR_SUBDOMAIN || "operator"
)
  .trim()
  .toLowerCase();

export function normalizeHostname(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  return rawHost.split(",")[0].trim().toLowerCase().split(":")[0];
}

export function isOperatorHostname(rawHost: string | null | undefined): boolean {
  const hostname = normalizeHostname(rawHost);
  if (!hostname || !OPERATOR_SUBDOMAIN) return false;
  return (
    hostname === `${OPERATOR_SUBDOMAIN}.localhost` ||
    hostname.startsWith(`${OPERATOR_SUBDOMAIN}.`)
  );
}

export function isAdminDemoEnabled(): boolean {
  const flag = (process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO ?? "true")
    .trim()
    .toLowerCase();
  return flag !== "false" && flag !== "0" && flag !== "off";
}

export function getMainPortalOrigin(currentHost?: string | null): string {
  const explicit = (process.env.NEXT_PUBLIC_PORTAL_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (explicit) return explicit;

  const raw = (currentHost || "").split(",")[0].trim().toLowerCase();
  if (raw) {
    const [hostOnly, port] = raw.split(":");
    const strippedHost =
      OPERATOR_SUBDOMAIN && hostOnly.startsWith(`${OPERATOR_SUBDOMAIN}.`)
        ? hostOnly.slice(OPERATOR_SUBDOMAIN.length + 1)
        : hostOnly;
    const isLocal =
      strippedHost === "localhost" ||
      strippedHost === "127.0.0.1" ||
      strippedHost.endsWith(".localhost");
    const protocol = isLocal ? "http" : "https";
    return `${protocol}://${strippedHost}${port ? `:${port}` : ""}`;
  }

  return "https://selat.site";
}

export function getMainPortalUrl(
  path = "/",
  currentHost?: string | null
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const host =
    currentHost ??
    (typeof window !== "undefined" ? window.location.host : null);
  return `${getMainPortalOrigin(host)}${normalizedPath}`;
}
