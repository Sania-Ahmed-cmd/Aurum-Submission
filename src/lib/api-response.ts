export function apiSuccess<T>(data: T, status = 200, message = "Request completed successfully") {
  return Response.json({ success: true, data, message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function apiError(code: string, message: string, status: number) {
  return Response.json({ success: false, error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}
