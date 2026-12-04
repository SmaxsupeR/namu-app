// Grammar search: by title and description, and by a real Korean form —
// "먹었잖아" finds -잖아요, "갈 것 같아요" finds -(으)ㄹ 것 같다.
import { TOPICS, type GrammarTopic } from './topics';

const HANGUL_RUN = /[가-힣]+/g;

/** Korean pieces of a topic's pattern that a real form ends with or contains. */
function markers(topic: GrammarTopic): string[] {
  const out = new Set<string>();
  for (const run of topic.pattern.match(HANGUL_RUN) ?? []) {
    out.add(run);
    // "잖아요" also matches the plain "잖아".
    if (run.length > 2 && run.endsWith('요')) out.add(run.slice(0, -1));
  }
  return [...out];
}

const MARKERS = new Map(TOPICS.map((t) => [t.id, markers(t)]));

const clean = (s: string) => s.normalize('NFC').replace(/[\s.?!,~…]+/g, '');

/** How well a Korean form matches a topic: the length of the longest marker it ends with or contains (0 = no match). */
function formScore(form: string, topic: GrammarTopic): number {
  let best = 0;
  for (const m of MARKERS.get(topic.id) ?? []) {
    const k = clean(m);
    if (k.length < 2) continue;
    const ends = form.endsWith(k) || form.endsWith(`${k}요`);
    // Inside the form only for longer pieces, so 있어 does not match everything.
    if (ends || (k.length >= 3 && form.includes(k))) best = Math.max(best, k.length + (ends ? 1 : 0));
  }
  return best;
}

/** Topics for a search: matches in title, pattern and summary first, then topics whose form the query looks like. */
export function searchTopics(query: string, topics: GrammarTopic[] = TOPICS): GrammarTopic[] {
  const q = query.trim().toLowerCase();
  if (!q) return topics;
  const text = topics.filter((x) => `${x.title} ${x.pattern} ${x.summary}`.toLowerCase().includes(q));
  if (!/[가-힣]/.test(q)) return text;
  const form = clean(q);
  const byForm = topics
    .filter((x) => !text.includes(x))
    .map((x) => ({ x, score: formScore(form, x) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.x);
  return [...text, ...byForm];
}

/**
 * A suggested order for beginners: what textbooks usually teach first. Topics
 * not listed follow in reference order, beginner level first.
 */
const START_ORDER = [
  'batchim', 'word-order', 'copula', 'topic', 'subject', 'polite', 'negation-copula', 'itta', 'object', 'place', 'eseo',
  'demonstratives', 'question-words', 'numbers', 'counters', 'past', 'negation', 'and-particles', 'also-only', 'want',
  'request', 'future', 'possessive', 'from-to', 'cannot', 'irregulars', 'and-connective', 'so-then', 'but', 'please-do',
  'can', 'progressive', 'lets', 'to-person', 'formal', 'honorific', 'honorific-words', 'topic-vs-subject', 'linking',
];

export const SUGGESTED_ORDER: string[] = (() => {
  const rest = [...TOPICS].sort((a, b) => a.level - b.level).map((t) => t.id);
  return [...START_ORDER.filter((id) => rest.includes(id)), ...rest.filter((id) => !START_ORDER.includes(id))];
})();

/** The first topic in the suggested order that has not been practised yet. */
export function nextTopic(started: ReadonlySet<string>): GrammarTopic | undefined {
  const id = SUGGESTED_ORDER.find((x) => !started.has(x));
  return id ? TOPICS.find((t) => t.id === id) : undefined;
}
