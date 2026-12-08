import { HttpException } from "@nestjs/common";
import { os } from "@orpc/server";
import { ApiError, type ApiContext, type ErrorCode } from "@pureportal/api";

const CODES: Record<number, ErrorCode> = {
  400: "invalid_input",
  401: "unauthorized",
  402: "forbidden",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  410: "not_found",
  412: "precondition_failed",
  422: "invalid_input",
  429: "rate_limited",
  502: "unavailable",
  503: "unavailable",
};

function messageOf(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === "string") return response;
  const message = (response as { message?: unknown }).message;
  if (Array.isArray(message)) return message.map(String).join("; ");
  return typeof message === "string" ? message : exception.message;
}

export const httpErrors = os.$context<ApiContext>().middleware(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    throw new ApiError(CODES[error.getStatus()] ?? "internal", messageOf(error));
  }
});
