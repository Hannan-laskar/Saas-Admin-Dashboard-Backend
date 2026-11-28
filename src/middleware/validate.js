import ApiError from '../utils/ApiError.js';

// validate({ body, params, query }) with zod schemas.
// The parsed body replaces req.body. Express 5's req.query is read-only, so all
// parsed parts are also exposed as req.validated.{body,params,query}.
export default function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    req.validated = {};

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        req.validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ location: part, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (details.length) return next(ApiError.badRequest('Validation failed', details));
    if (req.validated.body) req.body = req.validated.body;
    next();
  };
}
