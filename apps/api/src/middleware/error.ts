import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { logger } from "../config/logger";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ success: false, data: null, error: { code: "NOT_FOUND", message: "Route not found" } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      data: null,
      error: { code: "VALIDATION_ERROR", message: err.issues[0]?.message ?? "Invalid input" },
    });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ success: false, data: null, error: { code: err.code, message: err.message } });
    return;
  }
  logger.error({ err }, "Unhandled error");
  res.status(500).json({ success: false, data: null, error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
}

export function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ success: true, data, error: null });
}
