import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { ApiError } from '../lib/errors';

// Zod في الباك زي الفرونت: أي مدخل غلط يرجع 422 بأخطاء لكل حقل،
// والحقول الزيادة بتترفض (strict) عشان محدش يبعت role مثلًا من عنده.
export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fields = result.error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      }));
      return next(new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', fields));
    }
    req.body = result.data;
    return next();
  };
}
