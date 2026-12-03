/**
 * Sentiment via a multilingual lexicon - deterministic, zero network cost, instant.
 * Supports built-in English + Tagalog fallback words when called offline (tests /
 * client preview) AND accepts the live Dean-curated DB dictionary (`SentimentDictionary`)
 * so every added, recategorized, or removed word/phrase applies immediately.
 */
import type { SentimentDictionary, SentimentLabel, SentimentTerm } from '@/lib/types';

export type SentimentResult = { label: SentimentLabel; score: number };

const POSITIVE = new Set(
  `magaling mahusay husay galing salamat mabuti maayos malinaw tapat masipag matiyaga
   maasahan mabait maganda angkop epektibo mapagkumbaba mauunawaan mapagmalasakit
   masinop reliable good great excellent awesome amazing outstanding superb helpful
   approachable supportive dedicated passionate knowledgeable skilled competent
   thorough organized prepared responsive understanding considerate fair encouraging
   inspiring engaging effective efficient punctual consistent thoughtful generous
   humble hardworking professional articulate creative adaptive patient kind caring
   friendly respectful motivating insightful enjoy enjoyed appreciate appreciated
   grateful clear concise accessible accommodating flexible impressive commendable
   admirable wonderful fantastic brilliant thanks thank`
    .split(/\s+/)
    .filter(Boolean),
);

const NEGATIVE = new Set(
  `hirap nahihirapan magulo gulo malabo kulang maingay ingay nakakabagot nakakaantok
   nakakainis bwisit bastos mahirap bagal unreliable confusing unclear disorganized
   unprepared rude unfair biased arrogant dismissive impatient negligent lazy
   incompetent unresponsive unavailable absent tardy inconsistent harsh inconsiderate
   unhelpful useless boring dull monotone hostile condescending slow overwhelming
   punishing favoritism favorites unreasonable disrespectful insulting demoralizing
   intimidating terror late missing poor terrible awful bad worse worst hate hated
   dislike disappointed disappointing frustrated frustrating anger angry annoying
   annoyed strict vague mumbled rushed crammed outdated irresponsible unprofessional
   chaotic messy noisy unkind mean sarcastic`
    .split(/\s+/)
    .filter(Boolean),
);

// negators flip the polarity of the next sentiment-bearing word within window
const NEGATORS = new Set(
  `hindi hinde di wala walang wag huwag ayaw no not never none nothing without`
    .split(/\s+/)
    .filter(Boolean),
);

const WORD = /[a-z0-9][a-z0-9'-]*/g;

// multi-word Tagalog/Taglish/English phrases the token scan would otherwise miss
const PHRASES: [string, SentimentLabel][] = [
  ['walang kwenta', 'negative'],
  ['walang silbi', 'negative'],
  ['walang pakialam', 'negative'],
  ['walang malasakit', 'negative'],
  ['hindi maayos', 'negative'],
  ['hindi malinaw', 'negative'],
  ['hindi magaling', 'negative'],
  ['hindi mabait', 'negative'],
  ['sobrang hirap', 'negative'],
  ['hindi nagtuturo', 'negative'],
  ['laging late', 'negative'],
  ['hindi maintindihan', 'negative'],
  ['sobrang bilis', 'negative'],
  ['mabilis magsalita', 'negative'],
  ['hindi nageexplain', 'negative'],
  ['walang turo', 'negative'],
  ['madaling maintindihan', 'positive'],
  ['sobrang bait', 'positive'],
  ['napakabait', 'positive'],
  ['magaling magturo', 'positive'],
  ['maayos magturo', 'positive'],
  ['very good', 'positive'],
  ['no comment', 'neutral'],
];

type LexiconBuckets = {
  posWords: Set<string>;
  neuWords: Set<string>;
  negWords: Set<string>;
  phrases: [string, SentimentLabel][];
};

function buildBuckets(dictionary?: SentimentDictionary | SentimentTerm[] | null): LexiconBuckets {
  if (!dictionary) {
    return { posWords: POSITIVE, neuWords: new Set(), negWords: NEGATIVE, phrases: PHRASES };
  }
  const terms = Array.isArray(dictionary) ? dictionary : dictionary.terms;
  const posWords = new Set<string>();
  const neuWords = new Set<string>();
  const negWords = new Set<string>();
  const phrases: [string, SentimentLabel][] = [];

  for (const row of terms) {
    const clean = row.term.trim().toLowerCase();
    if (!clean) continue;
    if (/\s/.test(clean)) {
      phrases.push([clean, row.polarity]);
    } else if (row.polarity === 'positive') {
      posWords.add(clean);
    } else if (row.polarity === 'negative') {
      negWords.add(clean);
    } else {
      neuWords.add(clean);
    }
  }
  // Longer phrases match first so overlapping shorter phrases don't preempt them
  phrases.sort((a, b) => b[0].length - a[0].length);
  return { posWords, neuWords, negWords, phrases };
}

export async function classifyComment(
  text: string,
  dictionary?: SentimentDictionary | SentimentTerm[] | null,
): Promise<SentimentResult | null> {
  const { posWords, neuWords, negWords, phrases } = buildBuckets(dictionary);
  const lowered = text.toLowerCase();
  let phrasePos = 0;
  let phraseNeg = 0;
  let phraseNeu = 0;
  let haystack = lowered;
  for (const [phrase, polarity] of phrases) {
    if (!haystack.includes(phrase)) continue;
    if (polarity === 'positive') phrasePos++;
    else if (polarity === 'negative') phraseNeg++;
    else phraseNeu++;
    haystack = haystack.split(phrase).join(' '); // consumed - don't double count
  }

  const tokens = (haystack.match(WORD) ?? []).map((t) => t.replace(/^'+|'+$/g, ''));
  if (text.trim().length < 3 || (tokens.length === 0 && phrasePos + phraseNeg + phraseNeu === 0)) {
    return null;
  }

  let pos = phrasePos;
  let neg = phraseNeg;
  let neu = phraseNeu;
  let negation = 0;
  for (const t of tokens) {
    if (NEGATORS.has(t)) {
      negation = 3; // flips the next sentiment word within 3 tokens
      continue;
    }
    const pol = posWords.has(t) ? 1 : negWords.has(t) ? -1 : neuWords.has(t) ? 2 : 0;
    if (pol === 0) {
      if (negation > 0) negation--;
      continue;
    }
    if (pol === 2) {
      neu++;
      if (negation > 0) negation--;
      continue;
    }
    if (negation > 0) {
      negation--;
      if (pol > 0) neg++;
      else pos++;
    } else if (pol > 0) {
      pos++;
    } else {
      neg++;
    }
  }

  const net = pos - neg;
  if (net === 0 && pos === 0 && neg === 0) {
    return neu > 0 ? { label: 'neutral', score: 0.5 } : null;
  }
  const label: SentimentLabel = net > 0 ? 'positive' : net < 0 ? 'negative' : 'neutral';
  const score = Math.round(Math.min(0.9, 0.5 + 0.1 * Math.min(4, Math.abs(net))) * 1000) / 1000;
  return { label, score };
}

export type CommentSegment = {
  text: string;
  normalized: string;
  isWord: boolean;
};

/** Splits comment text into interactive word spans and untouched separators for click-a-word picking. */
export function splitCommentSegments(text: string): CommentSegment[] {
  const re = /([A-Za-z0-9][A-Za-z0-9'-]*)/g;
  const out: CommentSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      out.push({ text: text.slice(cursor, start), normalized: '', isWord: false });
    }
    const word = match[0];
    const normalized = word.toLowerCase().replace(/^'+|'+$/g, '');
    out.push({ text: word, normalized, isWord: normalized.length > 0 });
    cursor = start + word.length;
  }
  if (cursor < text.length) {
    out.push({ text: text.slice(cursor), normalized: '', isWord: false });
  }
  return out;
}

/**
 * Returns every word-segment index in `segments` matching `term` (single word or
 * multi-word phrase) so picking one occurrence highlights every identical match.
 */
export function findMatchingWordIndexes(
  segments: CommentSegment[],
  wordIndexes: number[],
  term: string,
): number[] {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (words.length === 1) {
    const target = words[0];
    return wordIndexes.filter((idx) => segments[idx]?.normalized === target);
  }
  const matched = new Set<number>();
  for (let i = 0; i <= wordIndexes.length - words.length; i++) {
    let allMatch = true;
    for (let j = 0; j < words.length; j++) {
      if (segments[wordIndexes[i + j]]?.normalized !== words[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      for (let j = 0; j < words.length; j++) matched.add(wordIndexes[i + j]);
    }
  }
  return [...matched];
}

/** Joins an inclusive word range between two segment indexes into a normalized phrase and span count. */
export function sliceWordPhrase(
  segments: CommentSegment[],
  wordIndexes: number[],
  segIdxA: number,
  segIdxB: number,
): { segIdx: number; spanCount: number; term: string } | null {
  const posA = wordIndexes.indexOf(segIdxA);
  const posB = wordIndexes.indexOf(segIdxB);
  if (posA < 0 || posB < 0) return null;
  const start = Math.min(posA, posB);
  const end = Math.max(posA, posB);
  const picked = wordIndexes.slice(start, end + 1);
  return {
    segIdx: picked[0],
    spanCount: picked.length,
    term: picked.map((i) => segments[i].normalized).join(' '),
  };
}
