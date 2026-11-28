import config from '../config/index.js';
import ApiError from '../utils/ApiError.js';

// MongoDB duplicate-key error (unique index violation) → 409 naming the field(s).
function fromDuplicateKey(err) {
  const fields = Object.keys(err.keyValue ?? err.keyPattern ?? {});
  return ApiError.conflict(
    fields.length ? `${fields.join(', ')} already exists` : 'Duplicate value',
    fields.length ? { fields } : undefined,
  );
}

// Express identifies error handlers by their 4-argument signature, so `_next` must stay.
export default function errorHandler(rawErr, _req, res, _next) {
  const err = rawErr?.code === 11000 ? fromDuplicateKey(rawErr) : rawErr;
  const statusCode = err.statusCode ?? 500;
  const isServerError = statusCode >= 500;

  if (isServerError && !config.isTest) {
    console.error(err);
  }

  res.status(statusCode).json({
    error: {
      message: isServerError && config.isProduction ? 'Internal server error' : err.message,
      ...(err.details && { details: err.details }),
      ...(!config.isProduction && isServerError && { stack: err.stack }),
    },
  });
}
