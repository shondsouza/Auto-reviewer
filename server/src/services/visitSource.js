/**
 * Where a visit came from, in words an operator reads at a glance: a category (Search, AI,
 * Social, GitHub, Link, Campaign or Direct) and a name ("Google", "Reddit", "dev.to").
 *
 * Search engines no longer pass the words that were searched for, so "Search · Google" is as
 * far as it goes. Campaign tags (utm_source and friends) are the only way to know more: put
 * them on links you share, such as `?utm_source=linkedin&utm_campaign=launch`.
 */

/**
 * [host test, category, name]. Checked in order: the AI assistants on google.com come first.
 * @type {[RegExp, string, string][]}
 */
const KNOWN = [
  [/^(chatgpt\.com|chat\.openai\.com)$/, 'AI', 'ChatGPT'],
  [/^perplexity\.ai$/, 'AI', 'Perplexity'],
  [/^claude\.ai$/, 'AI', 'Claude'],
  [/^gemini\.google\.com$/, 'AI', 'Gemini'],
  [/^copilot\.microsoft\.com$/, 'AI', 'Copilot'],
  [/^(google\.[a-z.]+|[a-z]+\.google\.[a-z.]+)$/, 'Search', 'Google'],
  [/^(bing\.com|cn\.bing\.com)$/, 'Search', 'Bing'],
  [/^(duckduckgo\.com|duck\.com)$/, 'Search', 'DuckDuckGo'],
  [/^search\.brave\.com$/, 'Search', 'Brave Search'],
  [/(^|\.)yahoo\.[a-z.]+$/, 'Search', 'Yahoo'],
  [/^yandex\.[a-z.]+$/, 'Search', 'Yandex'],
  [/^baidu\.com$/, 'Search', 'Baidu'],
  [/^ecosia\.org$/, 'Search', 'Ecosia'],
  [/^(github\.com|gist\.github\.com)$/, 'GitHub', 'GitHub'],
  [/^(x\.com|twitter\.com|t\.co)$/, 'Social', 'X'],
  [/^(linkedin\.com|lnkd\.in|[a-z]+\.linkedin\.com)$/, 'Social', 'LinkedIn'],
  [/^(reddit\.com|old\.reddit\.com|out\.reddit\.com)$/, 'Social', 'Reddit'],
  [/^news\.ycombinator\.com$/, 'Social', 'Hacker News'],
  [/^([a-z]+\.)?facebook\.com$/, 'Social', 'Facebook'],
  [/^(instagram\.com|l\.instagram\.com)$/, 'Social', 'Instagram'],
  [/^(youtube\.com|m\.youtube\.com|youtu\.be)$/, 'Social', 'YouTube'],
  [/^(discord\.com|discordapp\.com)$/, 'Social', 'Discord'],
  [/^(t\.me|web\.telegram\.org)$/, 'Social', 'Telegram'],
  [/^(threads\.net|threads\.com)$/, 'Social', 'Threads'],
  [/^bsky\.app$/, 'Social', 'Bluesky'],
  [/^dev\.to$/, 'Social', 'dev.to'],
  [/^([a-z0-9-]+\.)?medium\.com$/, 'Social', 'Medium'],
  [/^(wa\.me|web\.whatsapp\.com)$/, 'Social', 'WhatsApp'],
];

/** A campaign tag's source matched against the names above ("linkedin" -> Social, LinkedIn). */
function fromTag(tag) {
  const t = tag.toLowerCase();
  for (const [, category, name] of KNOWN) {
    if (name.toLowerCase().replace(/\s/g, '') === t.replace(/[\s_-]/g, '')) {
      return { source: category, sourceName: name };
    }
  }
  return null;
}

/**
 * @param {{ referrerHost?: string | null, utm?: { source?: string } | null }} visit
 *   `referrerHost` as `referrerHost()` returns it: "(direct)" when there was no referrer.
 * @returns {{ source: string, sourceName: string | null }}
 */
export function classifySource({ referrerHost, utm }) {
  const host = referrerHost && referrerHost !== '(direct)' ? referrerHost : null;
  if (host) {
    for (const [test, category, name] of KNOWN) {
      if (test.test(host)) return { source: category, sourceName: name };
    }
    return { source: 'Link', sourceName: host };
  }
  if (utm?.source) return fromTag(utm.source) ?? { source: 'Campaign', sourceName: utm.source };
  return { source: 'Direct', sourceName: null };
}
