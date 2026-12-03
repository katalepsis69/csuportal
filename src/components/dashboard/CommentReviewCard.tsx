'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { SoftSelect } from '@/components/SoftSelect';
import { reviewCommentSentiment, saveSentimentTerm, suggestCommentSentiment } from '@/lib/actions/sentiment';
import { splitCommentSegments } from '@/lib/sentiment';
import type { CommentRow, SentimentDictionary, SentimentLabel } from '@/lib/types';

export type ReviewCommentItem = CommentRow & {
  subject_code?: string;
  subject_name?: string;
  section_name?: string;
  faculty_name?: string;
};

const LABEL_TEXT: Record<SentimentLabel, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Critical',
};

const BOX_LABEL_TEXT: Record<SentimentLabel, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
};

function badgeClass(label: SentimentLabel | null | undefined) {
  if (label === 'positive') return 'bg-positive/10 text-positive border-positive/25';
  if (label === 'negative') return 'bg-negative/10 text-negative border-negative/25';
  return 'bg-muted text-muted-foreground border-border';
}

export function CommentReviewCard({
  comment,
  mode,
  dictionary = null,
  onReviewed,
  onTermAdded,
}: {
  comment: ReviewCommentItem;
  mode: 'dean' | 'faculty';
  dictionary?: SentimentDictionary | null;
  onReviewed?: (commentId: string, label: SentimentLabel) => void;
  onTermAdded?: (languageId: string, term: string, polarity: SentimentLabel) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [currentLabel, setCurrentLabel] = useState<SentimentLabel>(comment.label ?? 'neutral');
  const [reviewedAt, setReviewedAt] = useState<string | null>(comment.reviewed_at ?? null);
  const [suggestedLabel, setSuggestedLabel] = useState<SentimentLabel | null>(
    comment.suggested_label ?? null,
  );
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Click-a-word picker state (Dean mode only)
  const [selectedWordIndex, setSelectedWordIndex] = useState<number | null>(null);
  const [wordSpanCount, setWordSpanCount] = useState(1);
  const [customPhrase, setCustomPhrase] = useState('');
  const [pickedPolarity, setPickedPolarity] = useState<SentimentLabel>('positive');
  const [pickedLangId, setPickedLangId] = useState<string>('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const segments = useMemo(() => splitCommentSegments(comment.comment), [comment.comment]);
  const wordIndexes = useMemo(
    () => segments.map((s, idx) => (s.isWord ? idx : -1)).filter((idx) => idx >= 0),
    [segments],
  );

  // Fast lookup so already-known words show a subtle indicator dot inside comments
  const knownTermMap = useMemo(() => {
    const map = new Map<string, { polarity: SentimentLabel; languageName: string; languageId: string }>();
    if (!dictionary) return map;
    const langById = new Map(dictionary.languages.map((l) => [l.id, l.name]));
    for (const t of dictionary.terms) {
      map.set(t.term.toLowerCase(), {
        polarity: t.polarity,
        languageName: langById.get(t.language_id) ?? 'Custom',
        languageId: t.language_id,
      });
    }
    return map;
  }, [dictionary]);

  const defaultLangId = useMemo(() => {
    if (!dictionary || dictionary.languages.length === 0) return '';
    const nonEnglish = dictionary.languages.find((l) => l.slug !== 'english' && l.slug !== 'tagalog');
    return nonEnglish?.id ?? dictionary.languages.find((l) => l.slug === 'tagalog')?.id ?? dictionary.languages[0].id;
  }, [dictionary]);

  const openWordPicker = (segIdx: number) => {
    if (mode !== 'dean' || !dictionary || dictionary.languages.length === 0) return;
    const seg = segments[segIdx];
    if (!seg?.isWord) return;
    const existing = knownTermMap.get(seg.normalized);
    setSelectedWordIndex(segIdx);
    setWordSpanCount(1);
    setCustomPhrase(seg.normalized);
    setPickedPolarity(existing?.polarity ?? 'positive');
    setPickedLangId(existing?.languageId ?? defaultLangId);
    setFeedback(null);
  };

  const extendPhraseByOneWord = () => {
    if (selectedWordIndex == null) return;
    const posInWords = wordIndexes.indexOf(selectedWordIndex);
    if (posInWords < 0 || posInWords + wordSpanCount >= wordIndexes.length) return;
    const nextCount = wordSpanCount + 1;
    const pickedWords = wordIndexes
      .slice(posInWords, posInWords + nextCount)
      .map((i) => segments[i].normalized);
    setWordSpanCount(nextCount);
    setCustomPhrase(pickedWords.join(' '));
  };

  const handleDeanReview = (target: SentimentLabel) => {
    if (!comment.id || isPending) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewCommentSentiment(comment.id!, target);
      if (res.error) {
        setFeedback({ kind: 'err', text: res.error });
        return;
      }
      setCurrentLabel(target);
      setReviewedAt(new Date().toISOString());
      setSuggestedLabel(null);
      setFeedback({ kind: 'ok', text: `Marked ${LABEL_TEXT[target]}` });
      onReviewed?.(comment.id!, target);
      router.refresh();
    });
  };

  const handleFacultySuggest = (target: SentimentLabel) => {
    if (!comment.id || isPending) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await suggestCommentSentiment(comment.id!, target);
      if (res.error) {
        setFeedback({ kind: 'err', text: res.error });
        return;
      }
      setSuggestedLabel(target);
      setSuggestOpen(false);
      setFeedback({ kind: 'ok', text: `Suggested ${LABEL_TEXT[target]} to Dean` });
      router.refresh();
    });
  };

  const handleSaveWord = (e: React.FormEvent) => {
    e.preventDefault();
    const langId = pickedLangId || defaultLangId;
    if (!langId || !customPhrase.trim() || isPending) return;
    setFeedback(null);
    startTransition(async () => {
      const clean = customPhrase.trim().toLowerCase().replace(/\s+/g, ' ');
      const res = await saveSentimentTerm({
        languageId: langId,
        term: clean,
        polarity: pickedPolarity,
      });
      if (res.error) {
        setFeedback({ kind: 'err', text: res.error });
        return;
      }
      const langName = dictionary?.languages.find((l) => l.id === langId)?.name ?? 'dictionary';
      setSelectedWordIndex(null);
      setFeedback({ kind: 'ok', text: `Added "${clean}" to ${langName} (${BOX_LABEL_TEXT[pickedPolarity]})` });
      onTermAdded?.(langId, clean, pickedPolarity);
      router.refresh();
    });
  };

  const dateText = comment.at
    ? new Date(comment.at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })
    : '';

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      {/* Header strip: label, audit tags, subject context, date */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide border ${badgeClass(currentLabel)}`}
          >
            {LABEL_TEXT[currentLabel]}
          </span>
          {reviewedAt && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-muted text-foreground border border-border">
              Dean verified
            </span>
          )}
          {suggestedLabel && !reviewedAt && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-tint-gold text-gold-text border border-tint-gold-border">
              Faculty suggested: {LABEL_TEXT[suggestedLabel]}
            </span>
          )}
          {comment.auto_label && comment.auto_label !== currentLabel && (
            <span className="text-[11px] text-muted-foreground">
              Auto: {LABEL_TEXT[comment.auto_label]}
            </span>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums">{dateText}</span>
      </div>

      {(comment.subject_code || comment.faculty_name) && (
        <p className="text-[11px] font-medium text-muted-foreground">
          {[comment.subject_code, comment.section_name, comment.faculty_name].filter(Boolean).join(' · ')}
        </p>
      )}

      {/* Comment body: clickable words in Dean mode when dictionary is supplied */}
      <p className="text-sm text-foreground leading-relaxed">
        {mode === 'dean' && dictionary && dictionary.languages.length > 0
          ? segments.map((seg, idx) => {
              if (!seg.isWord) return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
              const known = knownTermMap.get(seg.normalized);
              const isSelected = selectedWordIndex === idx;
              const toneUnderline =
                known?.polarity === 'positive'
                  ? 'decoration-positive/60 underline underline-offset-4'
                  : known?.polarity === 'negative'
                    ? 'decoration-negative/60 underline underline-offset-4'
                    : known?.polarity === 'neutral'
                      ? 'decoration-zinc-400 underline underline-offset-4'
                      : 'hover:underline hover:decoration-primary/50 underline-offset-4';
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => openWordPicker(idx)}
                  title={
                    known
                      ? `${known.languageName} · ${BOX_LABEL_TEXT[known.polarity]} (click to edit)`
                      : 'Click word to add to sentiment dictionary'
                  }
                  className={`inline rounded px-0.5 transition-colors cursor-pointer ${toneUnderline} ${
                    isSelected ? 'bg-primary/15 text-primary font-semibold' : 'hover:bg-muted'
                  }`}
                >
                  {seg.text}
                </button>
              );
            })
          : comment.comment}
      </p>

      {/* Inline click-a-word picker */}
      {mode === 'dean' && selectedWordIndex != null && dictionary && (
        <form
          onSubmit={handleSaveWord}
          className="rounded-xl border border-border bg-muted/50 p-3 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              Add word or phrase to sentiment dictionary
            </span>
            <div className="flex items-center gap-2">
              {wordIndexes.indexOf(selectedWordIndex) + wordSpanCount < wordIndexes.length && (
                <button
                  type="button"
                  onClick={extendPhraseByOneWord}
                  className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                >
                  + Include next word
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedWordIndex(null)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor={`word-input-${comment.id ?? 'row'}`}>
                Word or phrase
              </label>
              <input
                id={`word-input-${comment.id ?? 'row'}`}
                type="text"
                value={customPhrase}
                onChange={(e) => setCustomPhrase(e.target.value)}
                required
                className="input"
                placeholder="e.g. mapia"
              />
            </div>
            <div>
              <label className="label" htmlFor={`lang-select-${comment.id ?? 'row'}`}>
                Language section
              </label>
              <SoftSelect
                id={`lang-select-${comment.id ?? 'row'}`}
                value={pickedLangId || defaultLangId}
                onValueChange={setPickedLangId}
                options={dictionary.languages.map((l) => ({ value: l.id, label: l.name }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Word polarity">
              {(['positive', 'neutral', 'negative'] as const).map((pol) => {
                const active = pickedPolarity === pol;
                return (
                  <button
                    key={pol}
                    type="button"
                    onClick={() => setPickedPolarity(pol)}
                    className={`min-h-11 rounded-lg px-3 text-xs font-semibold border transition-colors ${
                      active
                        ? pol === 'positive'
                          ? 'bg-positive text-white border-positive'
                          : pol === 'negative'
                            ? 'bg-negative text-white border-negative'
                            : 'bg-foreground text-white border-foreground'
                        : 'bg-card text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {BOX_LABEL_TEXT[pol]}
                  </button>
                );
              })}
            </div>
            <button type="submit" disabled={isPending} className="btn min-h-11">
              {isPending ? 'Saving...' : 'Save word'}
            </button>
          </div>
        </form>
      )}

      {/* Action footer */}
      {comment.id && mode === 'dean' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Verify comment sentiment">
            {(['positive', 'neutral', 'negative'] as const).map((pol) => {
              const active = currentLabel === pol;
              return (
                <button
                  key={pol}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleDeanReview(pol)}
                  className={`min-h-11 rounded-lg px-3 text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {active && reviewedAt ? `Verified ${LABEL_TEXT[pol]}` : LABEL_TEXT[pol]}
                </button>
              );
            })}
          </div>
          {dictionary && dictionary.languages.length > 0 && (
            <span className="text-[11px] text-muted-foreground">
              Click any word above to add it to a language list
            </span>
          )}
        </div>
      )}

      {comment.id && mode === 'faculty' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          {!suggestOpen ? (
            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="min-h-11 rounded-lg border border-border bg-muted/60 px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              {suggestedLabel ? 'Update suggestion for Dean' : 'Suggest correction'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {(['positive', 'neutral', 'negative'] as const).map((pol) => (
                <button
                  key={pol}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleFacultySuggest(pol)}
                  className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  Suggest {LABEL_TEXT[pol]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSuggestOpen(false)}
                className="min-h-11 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className={`text-xs font-medium ${
            feedback.kind === 'err' ? 'text-negative' : 'text-positive'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
