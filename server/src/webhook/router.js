import express, { Router } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { collectFeedback } from '../services/collectFeedback.js';
import { applyAccessChange } from '../services/accessChanges.js';
import { createDeliveryCache } from './deliveryCache.js';
import { parseEvent } from './parseEvent.js';
import { verifySignature } from './verifySignature.js';

/**
 * Express router for POST /webhooks/github.
 * Order matters: verify signature -> route event -> validate payload -> dedupe -> 202.
 * Nothing slow happens here; GitHub gives up after 10 seconds.
 * @param {{ onReviewJob: (job: import('../services/enqueueReview.js').ReviewJob) => boolean | void | Promise<boolean | void>,
 *   onFeedback?: (pr: object) => void,
 *   reviewsPaused?: boolean,
 *   onAccessChange?: (change: import('../services/accessChanges.js').AccessChange) => Promise<void> }} deps
 *   onReviewJob returns (or resolves to) false when it refused the job (queue closed for
 *   shutdown) and throws (or rejects) when the job could not be stored; any other value counts
 *   as accepted.
 * @returns {import('express').Router}
 */
export function createWebhookRouter({
  onReviewJob,
  onAccessChange = applyAccessChange,
  onFeedback = (pr) => void collectFeedback(pr),
  reviewsPaused = env.REVIEWS_PAUSED,
}) {
  const router = Router();
  const deliveries = createDeliveryCache();

  // express.raw keeps the body as a Buffer: the HMAC is over the exact bytes received.
  router.post('/webhooks/github', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const deliveryId = req.get('x-github-delivery') ?? 'unknown';

    if (!(await verifySignature(req.body, req.get('x-hub-signature-256')))) {
      logger.warn({ deliveryId }, 'webhook rejected: invalid signature');
      return res
        .status(401)
        .json({ error: { code: 'UNAUTHORIZED', message: 'Invalid signature' } });
    }

    if (deliveryId === 'unknown') {
      // Without the id we cannot de-duplicate; GitHub always sends it.
      return res
        .status(400)
        .json({ error: { code: 'VALIDATION_ERROR', message: 'Missing X-GitHub-Delivery header' } });
    }

    let result;
    try {
      result = parseEvent(
        req.get('x-github-event'),
        deliveryId,
        JSON.parse(req.body.toString('utf8')),
      );
    } catch (err) {
      if (!(err instanceof SyntaxError || err instanceof ZodError)) throw err;
      logger.warn({ deliveryId }, 'webhook rejected: invalid payload');
      return res
        .status(400)
        .json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payload' } });
    }

    if ('ignored' in result) return res.json({ status: 'ignored', reason: result.ignored });
    if (deliveries.isDuplicate(deliveryId)) {
      logger.info({ deliveryId }, 'webhook ignored: duplicate delivery');
      return res.json({ status: 'ignored', reason: 'duplicate_delivery' });
    }

    if ('access' in result) {
      // Deleting is quick, so do it before answering: if the database is down GitHub sees a
      // failed delivery, and start-up recovery asks for it again.
      try {
        await onAccessChange(result.access);
      } catch (err) {
        logger.error(
          { err, deliveryId, type: result.access.type },
          'could not apply access change',
        );
        // The id was recorded above (so concurrent copies stay de-duplicated); drop it, or the
        // redelivery GitHub or start-up recovery sends would be ignored as a duplicate.
        deliveries.forget(deliveryId);
        return res
          .status(500)
          .json({ error: { code: 'INTERNAL_ERROR', message: 'Could not process the event' } });
      }
      return res.json({ status: 'processed', type: result.access.type });
    }

    if ('feedback' in result) {
      // Reading reactions costs GitHub API calls but is not a review, so it ignores the pause.
      onFeedback(result.feedback);
      return res.status(202).json({ status: 'queued', type: 'feedback' });
    }

    if (reviewsPaused) {
      // Answered 200, so GitHub counts it delivered and will not replay it later.
      logger.info({ deliveryId, repo: result.job.repo }, 'reviews paused, delivery ignored');
      return res.json({ status: 'ignored', reason: 'paused' });
    }

    let accepted;
    try {
      accepted = await onReviewJob(result.job);
    } catch (err) {
      // The job could not be stored. Answer as failed so GitHub marks the delivery failed and
      // start-up recovery asks for it again, and drop the id so that redelivery is not a "duplicate".
      deliveries.forget(deliveryId);
      logger.error({ err, deliveryId }, 'could not queue review job');
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_ERROR', message: 'Could not queue the review' } });
    }
    if (accepted === false) {
      // Shutting down: answer as failed so GitHub marks the delivery failed and start-up recovery
      // asks for it again. Drop the id too, or that redelivery would be ignored as a duplicate.
      deliveries.forget(deliveryId);
      logger.warn({ deliveryId, repo: result.job.repo }, 'review not queued: shutting down');
      return res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Server is shutting down, try again' },
      });
    }
    logger.info({ deliveryId, repo: result.job.repo, pr: result.job.prNumber }, 'review queued');
    return res.status(202).json({ status: 'queued' });
  });

  return router;
}
