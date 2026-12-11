// Public surface of the store module: the only place Mongoose is used.
export {
  createSession,
  deleteSession,
  deleteSessionsForUser,
  expireSessionAccess,
  findSession,
  saveSessionAccess,
} from './sessionRepository.js';
export {
  addAdmin,
  findAdminEmail,
  isAdminEmail,
  listAdmins,
  removeAdmin,
} from './adminRepository.js';
export { claimLimitNotice, getDayUsage, reserveUsage, utcDay } from './usageRepository.js';
export { connectDb, disconnectDb, isDbConnected } from './connection.js';
export {
  forgetVisitSalt,
  getSessionStats,
  getVisitSalt,
  getVisitStats,
  listOnlineSessions,
  listRecentSessions,
  listRecentVisits,
  recordSessionPing,
  recordSessionView,
  recordVisit,
} from './visitRepository.js';
export {
  countInstallations,
  recordInstallation,
  recordInstallationRemoved,
} from './installationRepository.js';
/** @typedef {import('./reviewRepository.js').AccessScope} AccessScope */

export {
  deleteReviewJob,
  deleteReviewJobsByInstallation,
  deleteReviewJobsByRepoIds,
  listReviewJobs,
  releaseInterruptedClaim,
  saveReviewJob,
  startReviewJob,
} from './reviewJobRepository.js';
export {
  backfillExpiry,
  claimReview,
  completeReview,
  deleteReviewsByInstallation,
  deleteReviewsByRepoIds,
  failInterruptedReviews,
  failReview,
  findPostedReviewsForPr,
  findReviewById,
  findReviews,
  getAdminReviewStats,
  getReviewStats,
  listReposMissingRepoId,
  saveReactions,
  scopeFilter,
  setRepoIdForRepo,
} from './reviewRepository.js';
