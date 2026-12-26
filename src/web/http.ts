import type { Context } from "hono";
import { ZodError } from "zod";

/** Reads a JSON or multipart body as a plain object, ready for a schema. */
export async function readBody(c: Context): Promise<Record<string, unknown>> {
  const contentType = c.req.header("content-type") ?? "";
  return contentType.includes("multipart/form-data")
    ? c.req.parseBody({ all: true })
    : c.req.json();
}

/** The uploaded file, or null when the field is missing or left empty. */
export function readFile(
  body: Record<string, unknown>,
  key: string,
): File | null {
  const value = body[key];
  return value instanceof File && value.size > 0 ? value : null;
}

/**
 * Domain code reports bad input by throwing a plain Error whose message is
 * written for the user. Anything else is a bug and stays out of the response.
 */
export function handleApiError(err: Error, c: Context): Response {
  if (err instanceof ZodError) {
    const { path, message } = err.issues[0];
    const field = path.join(".");
    return c.json({ error: field ? `${field}: ${message}` : message }, 400);
  }
  if (err instanceof SyntaxError) {
    return c.json({ error: "The request body is not valid JSON." }, 400);
  }
  if (err.constructor === Error) return c.json({ error: err.message }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on the server." }, 500);
}
