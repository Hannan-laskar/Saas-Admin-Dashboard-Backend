import config from '../config/index.js';

// Express identifies error handlers by their 4-argument signature, so `_next` must stay.
export default function errorHandler(err, _req, res, _next) {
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
