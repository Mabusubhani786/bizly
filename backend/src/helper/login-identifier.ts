const clean = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";

export function loginIdentifier(body?: { user_name?: unknown; email?: unknown; identifier?: unknown }) {
  const username = clean(body?.user_name);
  if (username) return { field: "user_name" as const, value: username };

  const identifier = clean(body?.identifier);
  if (identifier) return { field: identifier.includes("@") ? "email" as const : "user_name" as const, value: identifier };

  return { field: "email" as const, value: clean(body?.email) };
}
