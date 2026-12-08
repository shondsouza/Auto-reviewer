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
 * Stable codes and fixed messages for the client errors body-parser raises. The messages are
 * our own: body-parser's (and JSON.parse's) can quote part of the body back.
 */
const BODY_ERRORS = {
  'entity.parse.failed': [
    'INVALID_BODY',
    'Request body could not be parsed. Check that it is valid JSON',
  ],
  'charset.unsupported': ['UNSUPPORTED_MEDIA_TYPE', 'Request body charset is not supported'],
  'encoding.unsupported': ['UNSUPPORTED_MEDIA_TYPE', 'Request body encoding is not supported'],
};

/**
 * Final error middleware: log the error, return a safe body (never a stack trace or message
 * from inside the app). Express recognises error middleware by its four arguments.
 * A bad request body is the client's mistake, not ours: answer 4xx and log it at warn, so
 * nobody can fill the error log or the 500 rate just by sending broken JSON.
 */
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    logger.warn({ limit: err.limit, length: err.length }, 'request body too large');
    return res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'Request body is too large'));
  }
  // body-parser (via http-errors) sets `expose` only on errors that are safe to show the client.
  const status = err?.status ?? err?.statusCode;
  if (err?.expose === true && Number.isInteger(status) && status >= 400 && status < 500) {
    const [code, message] =
      BODY_ERRORS[err.type] ??
      (status === 415
        ? ['UNSUPPORTED_MEDIA_TYPE', 'Request body type is not supported']
        : ['BAD_REQUEST', 'The request could not be processed']);
    // Only the type and status are logged: the error message may contain part of the body.
    logger.warn({ type: err.type, status }, 'rejected a bad request');
    return res.status(status).json(errorBody(code, message));
  }
  logger.error({ err }, 'unhandled request error');
  res.status(500).json(errorBody('INTERNAL_ERROR', 'Something went wrong'));
}
