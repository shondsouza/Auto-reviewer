import { logger } from '../config/logger.js';

/** The one error shape every non-2xx response uses. */
export function errorBody(code, message, details) {
  return { error: { code, message, ...(details && { details }) } };
}

function validate(schema, source) {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join('.') || source,
        message: i.message,
      }));
      return res.status(400).json(errorBody('VALIDATION_ERROR', `Invalid ${source}`, details));
    }
    // Express 5 makes req.query read-only, so validated values go on res.locals.
    res.locals[source] = result.data;
    return next();
  };
}

/**
 * Middleware: validate req.query with a Zod schema; on failure respond 400 with per-field details.
 * The parsed (coerced, defaulted) values are available as `res.locals.query`.
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
export const validateQuery = (schema) => validate(schema, 'query');

/**
 * Middleware: validate req.params with a Zod schema (parsed values in `res.locals.params`).
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
export const validateParams = (schema) => validate(schema, 'params');

/**
 * Middleware: validate req.body with a Zod schema (parsed values in `res.locals.body`).
 * A missing or non-JSON body is validated as an empty object.
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
export const validateBody = (schema) => (req, res, next) => {
  req.body ??= {};
  return validate(schema, 'body')(req, res, next);
};

/** Respond 404 JSON for any route nothing else handled. */
export function notFound(_req, res) {
  res.status(404).json(errorBody('NOT_FOUND', 'Route not found'));
}

/**
 * Final error middleware: log the error, return a safe body (never a stack trace or message
 * from inside the app). Express recognises error middleware by its four arguments.
 * A body over the size limit is the client's mistake, not ours: answer 413 and log it quietly.
 */
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    logger.warn({ limit: err.limit, length: err.length }, 'request body too large');
    return res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'Request body is too large'));
  }
  logger.error({ err }, 'unhandled request error');
  res.status(500).json(errorBody('INTERNAL_ERROR', 'Something went wrong'));
}
