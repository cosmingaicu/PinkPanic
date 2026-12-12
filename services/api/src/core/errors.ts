/** Erorile 4xx ridicate de express.json (JSON invalid, body prea mare etc.). */
export function fromBodyParserError(err: unknown): HttpError | null {
  if (!(err instanceof Error)) return null;
  const { type, status } = err as Error & { type?: unknown; status?: unknown };
  if (typeof type !== "string" || typeof status !== "number") return null;
  if (status < 400 || status >= 500) return null;

  if (type === "entity.parse.failed") {
    return new HttpError(status, "JSON invalid în corpul cererii");
  }
  if (type === "entity.too.large") {
    return new HttpError(status, "Corpul cererii este prea mare");
  }
  return new HttpError(status, "Corpul cererii nu poate fi citit");
}

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}
