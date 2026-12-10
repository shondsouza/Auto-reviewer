/** Where "Install" buttons go. VITE_INSTALL_URL overrides it (e.g. for a staging App). */
export const INSTALL_URL =
  import.meta.env.VITE_INSTALL_URL ?? 'https://github.com/apps/autoreviewer-app/installations/new';
export const SOURCE_URL = 'https://github.com/shondsouza/Auto-reviewer';
export const REPORT_BUG_URL = `${SOURCE_URL}/issues/new/choose`;
export const QA_REPORT_URL = `${SOURCE_URL}/blob/main/docs/archive/QA_REPORT.md`;
export const SITE_URL = 'https://autoreviewerapp-mu.vercel.app';

/**
 * The author's profiles for the footer. Placeholders until filled in: a null URL renders the
 * label as plain text, so there is never a dead link.
 */
export const AUTHOR = {
  name: "Shon D'souza",
  github: null, // e.g. 'https://github.com/<username>'
  linkedin: null, // e.g. 'https://www.linkedin.com/in/<profile>'
};
