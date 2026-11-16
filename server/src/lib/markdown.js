/**
 * Render untrusted text (a file path from a pull request) as Markdown inline code.
 * File names may legally contain backticks, newlines or "@", which could otherwise break out
 * of the code span and inject Markdown or @mentions into the bot's own comment.
 * @param {string} text
 * @returns {string}
 */
export function inlineCode(text) {
  const safe = String(text)
    .replace(/\p{Cc}/gu, ' ')
    .replaceAll('`', "'")
    .slice(0, 200);
  return `\`${safe}\``;
}
