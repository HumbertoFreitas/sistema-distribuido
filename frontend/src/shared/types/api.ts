export type ApiError = {
  status: number | null;
  code: string;
  message: string;
  details?: unknown;
};

export function isApiError(value: unknown): value is ApiError {
  return typeof value === "object" && value !== null &&
    "status" in value && (value.status === null ||
      (typeof value.status === "number" && Number.isInteger(value.status))) &&
    "code" in value && typeof value.code === "string" &&
    "message" in value && typeof value.message === "string";
}
