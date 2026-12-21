/**
 * Facts only the owner can supply. While any of them is missing, every page shows a draft notice
 * and asks search engines not to index it.
 */
export const SUPPORT_EMAIL: string | null = null;
/** The person or company that answers for Taughtly under privacy and contract law. */
export const LEGAL_NAME: string | null = null;
export const GOVERNING_LAW: string | null = null;
/** Set when the owner or a lawyer has approved the privacy policy and terms, such as "2 January 2027". */
export const EFFECTIVE_DATE: string | null = null;
/** Where people download the recorder's zip. Until it is set, the page says to use the link they were given. */
export const RECORDER_URL: string | null = null;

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
