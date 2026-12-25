// أخطاء الـAPI بأكواد ثابتة (docs/API-CONTRACT.md §8) — الفرونت بيترجم
// الكود لرسالة، فالكود ما يتغيرش حتى لو الرسالة اتغيرت.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, message: string) => new ApiError(400, code, message);
export const unauthenticated = (message = 'You must sign in first') =>
  new ApiError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'You do not have access to this') =>
  new ApiError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Record') => new ApiError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, message: string, details?: unknown) =>
  new ApiError(409, code, message, details);
