export type ErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "CONFLICT" | "RATE_LIMITED";

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super("UNAUTHENTICATED", "Please sign in");
  }
}

export const notFound = () => new AppError("NOT_FOUND", "Not found");
export const forbidden = () => new AppError("FORBIDDEN", "You don't have permission to do that");
export const conflict = (msg: string) => new AppError("CONFLICT", msg);
export const validation = (fieldErrors: Record<string, string[]>, message = Object.values(fieldErrors).flat()[0] ?? "Invalid input") =>
  new AppError("VALIDATION", message, fieldErrors);
export const isUnique = (e: unknown) => (e as { code?: string })?.code === "SQLITE_CONSTRAINT_UNIQUE";
