export const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
};

export class HttpError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function json(statusCode, payload) {
  return {
    statusCode,
    headers: { ...CORS_HEADERS },
    body: JSON.stringify(payload),
  };
}

export const ok = (payload) => json(200, payload);
export const created = (payload) => json(201, payload);
export const badRequest = (message, details) =>
  json(400, { error: "BAD_REQUEST", message, ...(details ? { details } : {}) });
export const notFound = (message) => json(404, { error: "NOT_FOUND", message });
export const conflict = (payload) =>
  json(409, typeof payload === "string" ? { error: "CONFLICT", message: payload } : payload);
export const serverError = (err) => {
  console.error("Unhandled Lambda error:", err);
  return json(500, {
    error: "INTERNAL_ERROR",
    message: err?.message || "Internal server error",
  });
};

export function parseBody(event) {
  if (!event?.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;

  if (!raw || !raw.trim()) return {};

  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "Request body must be a JSON object.");
    }
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "Invalid JSON in request body.");
  }
}

export function getRouteInfo(event) {
  const method = (
    event?.requestContext?.http?.method ||
    event?.httpMethod ||
    "GET"
  ).toUpperCase();
  const path = event?.rawPath || event?.path || "/";
  const pathParameters = event?.pathParameters || {};
  return { method, path, pathParameters };
}

export function slugifyId(prefix, text) {
  const slug = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${slug || "item"}-${rand}`;
}
