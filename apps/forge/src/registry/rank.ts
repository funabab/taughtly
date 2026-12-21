import type { RegisteredSkill } from '@taughtly/skill-schema';

export interface RankedSkill {
  record: RegisteredSkill;
  score: number;
  reason: string;
}

const STOP_WORDS = new Set(
  'a an and any are can do find for from get have i in is it me my of on or please run show skill skills taughtly that the there this to use want what which with you'.split(
    ' ',
  ),
);

function words(value: string): string[] {
  const found = value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  // A light plural rule is enough for "orders" to find "order".
  return found
    .filter((word) => !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word));
}

/** Ranks by shared words, with the name counting double. An empty query lists everything. */
export function rankSkills(records: RegisteredSkill[], query: string): RankedSkill[] {
  const terms = [...new Set(words(query))];
  if (terms.length === 0) {
    return records.map((record) => ({ record, score: 0, reason: 'Available to this person' }));
  }
  return records
    .map((record) => {
      const { title, intent, input_schema } = record.contract;
      const nameWords = new Set(words(title));
      const otherWords = new Set(
        words(
          [
            intent,
            ...Object.values(input_schema.properties).map((field) => field.title ?? ''),
          ].join(' '),
        ),
      );
      const matched = terms.filter((term) => nameWords.has(term) || otherWords.has(term));
      const score = matched.reduce((total, term) => total + (nameWords.has(term) ? 2 : 1), 0);
      return { record, score, reason: `Matches: ${matched.join(', ')}` };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
}
