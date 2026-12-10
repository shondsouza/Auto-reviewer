/** Review vocabulary shared by the LLM schema, the database model, the API and the summary. */
export const SEVERITIES = Object.freeze(['critical', 'warning', 'info']);
export const CATEGORIES = Object.freeze([
  'bug',
  'security',
  'error-handling',
  'logic',
  'performance',
]);
// How sure the model is that a finding is real. Ordered most to least sure.
export const CONFIDENCES = Object.freeze(['high', 'medium', 'low']);
