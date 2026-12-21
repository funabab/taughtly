/**
 * Facts only the owner can supply. While any of them is missing, every page shows a draft notice
 * and asks search engines not to index it.
 */
export const SUPPORT_EMAIL: string | null = 'hello@devfunsho.me';
/** The person or company that answers for Taughtly under privacy and contract law. */
export const LEGAL_NAME: string | null = 'Funabab';
export const GOVERNING_LAW: string | null = 'Nigeria';
/** Set when the owner or a lawyer has approved the privacy policy and terms, such as "2 January 2027". */
export const EFFECTIVE_DATE: string | null = '21 December 2026';
/**
 * Where people download the recorder's zip. `pnpm deploy:production` builds it into `public/`, so it is
 * missing in local development. Without an address, the page says to use the link they were given.
 */
export const RECORDER_URL: string | null = '/taughtly-recorder.zip';

export const IS_DRAFT = !(SUPPORT_EMAIL && LEGAL_NAME && GOVERNING_LAW && EFFECTIVE_DATE);

export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: title === 'Taughtly' ? title : `${title} | Taughtly` },
      { name: 'description', content: description },
      ...(IS_DRAFT ? [{ name: 'robots', content: 'noindex' }] : []),
    ],
  };
}
