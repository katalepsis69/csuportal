'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { SoftSelect } from '@/components/SoftSelect';
import {
  reviewCommentSentiment,
  saveSentimentTermsBatch,
  suggestCommentSentiment,
} from '@/lib/actions/sentiment';
import { findMatchingWordIndexes, splitCommentSegments } from '@/lib/sentiment';
import type { CommentRow, SentimentDictionary, SentimentLabel } from '@/lib/types';

export type ReviewCommentItem = CommentRow & {
  subject_code?: string;
  subject_name?: string;
  section_name?: string;
  faculty_name?: string;
};

type StagedWordItem = {
  key: string;
  segIdx: number;
  spanCount: number;
  term: string;
  polarity: SentimentLabel;
  languageId: string;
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

function toneTextClass(tone: SentimentLabel) {
  if (tone === 'positive') return 'text-positive';
  if (tone === 'negative') return 'text-negative';
  return 'text-foreground';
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

  const propSig = `${comment.id ?? ''}:${comment.label ?? ''}:${comment.reviewed_at ?? ''}:${comment.suggested_label ?? ''}`;
  const [reviewOverride, setReviewOverride] = useState<{
    sig: string;
    label: SentimentLabel;
    reviewedAt: string | null;
    suggestedLabel: SentimentLabel | null;
  } | null>(null);
  const activeOverride = reviewOverride?.sig === propSig ? reviewOverride : null;
  const currentLabel = activeOverride?.label ?? comment.label ?? 'neutral';
  const reviewedAt = activeOverride ? activeOverride.reviewedAt : (comment.reviewed_at ?? null);
  const suggestedLabel = activeOverride ? activeOverride.suggestedLabel : (comment.suggested_label ?? null);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Multi-word sticky queue state (Dean mode)
  const [stagedItems, setStagedItems] = useState<StagedWordItem[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [stickyPolarity, setStickyPolarity] = useState<SentimentLabel>(comment.label ?? 'negative');
  const [stickyLangId, setStickyLangId] = useState<string>('');
  const [feedback, setFeedback] = useState<{ tone: SentimentLabel; text: string } | null>(null);

  const segments = useMemo(() => splitCommentSegments(comment.comment), [comment.comment]);
  const wordIndexes = useMemo(
    () => segments.map((s, idx) => (s.isWord ? idx : -1)).filter((idx) => idx >= 0),
    [segments],
  );

  const langById = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of dictionary?.languages ?? []) map.set(l.id, l.name);
    return map;
  }, [dictionary]);

  // Fast lookup so already-known words show their polarity underline inside comments
  const knownTermMap = useMemo(() => {
    const map = new Map<string, { polarity: SentimentLabel; languageName: string; languageId: string }>();
    if (!dictionary) return map;
    for (const t of dictionary.terms) {
      map.set(t.term.toLowerCase(), {
        polarity: t.polarity,
        languageName: langById.get(t.language_id) ?? 'Custom',
        languageId: t.language_id,
      });
    }
    return map;
  }, [dictionary, langById]);

  const fallbackLangId = useMemo(() => {
    if (!dictionary || dictionary.languages.length === 0) return '';
    const nonBase = dictionary.languages.find((l) => l.slug !== 'english' && l.slug !== 'tagalog');
    return nonBase?.id ?? dictionary.languages.find((l) => l.slug === 'tagalog')?.id ?? dictionary.languages[0].id;
  }, [dictionary]);

  const effectiveStickyLangId = stickyLangId || fallbackLangId;
  const activeItem = stagedItems.find((item) => item.key === activeKey) ?? stagedItems[stagedItems.length - 1] ?? null;

  const stagedBySegIdx = useMemo(() => {
    const map = new Map<number, StagedWordItem>();
    for (const item of stagedItems) {
      const matches = findMatchingWordIndexes(segments, wordIndexes, item.term);
      if (matches.length === 0) {
        map.set(item.segIdx, item);
        continue;
      }
      for (const idx of matches) map.set(idx, item);
    }
    return map;
  }, [stagedItems, segments, wordIndexes]);

  const handleWordClick = (segIdx: number) => {
    if (mode !== 'dean' || !dictionary || dictionary.languages.length === 0) return;
    const seg = segments[segIdx];
    if (!seg?.isWord) return;
    setFeedback(null);

    const existingStaged =
      stagedBySegIdx.get(segIdx) ??
      stagedItems.find((item) => item.term.trim().toLowerCase() === seg.normalized);
    if (existingStaged) {
      setActiveKey(existingStaged.key);
      return;
    }

    const known = knownTermMap.get(seg.normalized);
    // Keep sticky polarity for rapid tagging, but preserve a known word's existing language so we update in-place instead of duplicating across languages.
    const nextPolarity = stagedItems.length > 0 ? stickyPolarity : (known?.polarity ?? stickyPolarity);
    const nextLangId = known?.languageId ?? effectiveStickyLangId;
    const key = `${segIdx}`;
    setStagedItems((prev) => [
      ...prev,
      {
        key,
        segIdx,
        spanCount: 1,
        term: seg.normalized,
        polarity: nextPolarity,
        languageId: nextLangId,
      },
    ]);
    setActiveKey(key);
    setStickyPolarity(nextPolarity);
    setStickyLangId(nextLangId);
  };

  const updateActiveItem = (patch: Partial<Pick<StagedWordItem, 'term' | 'polarity' | 'languageId' | 'spanCount'>>) => {
    if (!activeItem) return;
    if (patch.polarity) setStickyPolarity(patch.polarity);
    if (patch.languageId) setStickyLangId(patch.languageId);
    setStagedItems((prev) =>
      prev.map((item) => (item.key === activeItem.key ? { ...item, ...patch } : item)),
    );
  };

  const removeStagedItem = (key: string) => {
    setStagedItems((prev) => {
      const next = prev.filter((item) => item.key !== key);
      if (activeKey === key) setActiveKey(next[next.length - 1]?.key ?? null);
      return next;
    });
  };

  const extendPhraseByOneWord = () => {
    if (!activeItem) return;
    const posInWords = wordIndexes.indexOf(activeItem.segIdx);
    if (posInWords < 0 || posInWords + activeItem.spanCount >= wordIndexes.length) return;
    const nextCount = activeItem.spanCount + 1;
    const pickedWords = wordIndexes
      .slice(posInWords, posInWords + nextCount)
      .map((i) => segments[i].normalized);
    updateActiveItem({ spanCount: nextCount, term: pickedWords.join(' ') });
  };

  const handleDeanReview = (target: SentimentLabel) => {
    if (!comment.id || isPending) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewCommentSentiment(comment.id!, target);
      if (res.error) {
        setFeedback({ tone: 'negative', text: res.error });
        return;
      }
      setReviewOverride({
        sig: propSig,
        label: target,
        reviewedAt: new Date().toISOString(),
        suggestedLabel: null,
      });
      setStickyPolarity(target);
      setFeedback({ tone: target, text: `Marked ${LABEL_TEXT[target]}` });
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
        setFeedback({ tone: 'negative', text: res.error });
        return;
      }
      setReviewOverride({
        sig: propSig,
        label: currentLabel,
        reviewedAt,
        suggestedLabel: target,
      });
      setSuggestOpen(false);
      setFeedback({ tone: target, text: `Suggested ${LABEL_TEXT[target]} to Dean` });
      router.refresh();
    });
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (stagedItems.length === 0 || isPending) return;
    setFeedback(null);
    const snapshot = stagedItems.map((item) => ({
      languageId: item.languageId || fallbackLangId,
      term: item.term.trim().toLowerCase().replace(/\s+/g, ' '),
      polarity: item.polarity,
    }));
    startTransition(async () => {
      const res = await saveSentimentTermsBatch(snapshot);
      if (res.error) {
        setFeedback({ tone: 'negative', text: res.error });
        return;
      }
      const uniquePolarities = new Set(snapshot.map((s) => s.polarity));
      const feedbackTone: SentimentLabel =
        uniquePolarities.size === 1 ? snapshot[0].polarity : 'neutral';
      const summary =
        snapshot.length === 1
          ? `Added "${snapshot[0].term}" to ${langById.get(snapshot[0].languageId) ?? 'dictionary'} (${BOX_LABEL_TEXT[snapshot[0].polarity]})`
          : `Saved ${snapshot.length} words to sentiment dictionary.`;
      setStagedItems([]);
      setActiveKey(null);
      setFeedback({ tone: feedbackTone, text: summary });
      for (const s of snapshot) onTermAdded?.(s.languageId, s.term, s.polarity);
      router.refresh();
    });
  };

  const dateText = comment.at
    ? new Date(comment.at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })
    : '';

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      {/* Header strip */}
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

      {/* Comment body: clickable words highlight by staged or saved polarity */}
      <p className="text-sm text-foreground leading-relaxed">
        {mode === 'dean' && dictionary && dictionary.languages.length > 0
          ? segments.map((seg, idx) => {
              if (!seg.isWord) return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
              const staged = stagedBySegIdx.get(idx);
              const known = knownTermMap.get(seg.normalized);
              const polarity = staged?.polarity ?? known?.polarity ?? null;
              const isFocused = staged != null && staged.key === activeItem?.key;

              const polarityClasses =
                polarity === 'positive'
                  ? 'decoration-positive underline underline-offset-4 bg-positive/10 text-positive'
                  : polarity === 'negative'
                    ? 'decoration-negative underline underline-offset-4 bg-negative/10 text-negative'
                    : polarity === 'neutral'
                      ? 'decoration-zinc-500 underline underline-offset-4 bg-muted text-foreground'
                      : 'hover:underline hover:decoration-primary/50 underline-offset-4 hover:bg-muted';

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleWordClick(idx)}
                  title={
                    staged
                      ? `Staged: ${BOX_LABEL_TEXT[staged.polarity]} (${langById.get(staged.languageId) ?? ''})`
                      : known
                        ? `${known.languageName} · ${BOX_LABEL_TEXT[known.polarity]} (click to update)`
                        : 'Click word to queue for dictionary'
                  }
                  className={`inline rounded px-1 transition-colors cursor-pointer ${polarityClasses} ${
                    isFocused ? 'ring-2 ring-primary/50 font-semibold' : staged ? 'font-medium' : ''
                  }`}
                >
                  {seg.text}
                </button>
              );
            })
          : comment.comment}
      </p>

      {/* Inline multi-word batch queue picker */}
      {mode === 'dean' && activeItem && dictionary && (
        <form
          onSubmit={handleSaveBatch}
          className="rounded-xl border border-border bg-muted/50 p-3 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              Add word or phrase to sentiment dictionary ({stagedItems.length} queued)
            </span>
            <div className="flex items-center gap-2">
              {wordIndexes.indexOf(activeItem.segIdx) + activeItem.spanCount < wordIndexes.length && (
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
                onClick={() => {
                  setStagedItems([]);
                  setActiveKey(null);
                }}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Clear all
              </button>
            </div>
          </div>

          {/* Staged queue pills — click any pill to adjust it, × to unstage */}
          <div className="flex flex-wrap gap-1.5">
            {stagedItems.map((item) => {
              const isFocused = item.key === activeItem.key;
              const pillTone =
                item.polarity === 'positive'
                  ? 'bg-positive/10 text-positive border-positive/30'
                  : item.polarity === 'negative'
                    ? 'bg-negative/10 text-negative border-negative/30'
                    : 'bg-card text-foreground border-border';
              return (
                <span
                  key={item.key}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${pillTone} ${
                    isFocused ? 'ring-2 ring-primary/40' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveKey(item.key)}
                    className="cursor-pointer hover:underline"
                  >
                    {item.term} · {BOX_LABEL_TEXT[item.polarity]} ({langById.get(item.languageId) ?? ''})
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStagedItem(item.key)}
                    aria-label={`Remove ${item.term} from staged words`}
                    className="ml-0.5 rounded px-1 opacity-75 hover:opacity-100 hover:bg-black/10"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor={`word-input-${comment.id ?? 'row'}`}>
                Selected word or phrase
              </label>
              <input
                id={`word-input-${comment.id ?? 'row'}`}
                type="text"
                value={activeItem.term}
                onChange={(e) => updateActiveItem({ term: e.target.value })}
                required
                className="input bg-card"
                placeholder="e.g. mapia"
              />
            </div>
            <div>
              <label className="label" htmlFor={`lang-select-${comment.id ?? 'row'}`}>
                Language section
              </label>
              <SoftSelect
                id={`lang-select-${comment.id ?? 'row'}`}
                value={activeItem.languageId}
                onValueChange={(val) => updateActiveItem({ languageId: val })}
                options={dictionary.languages.map((l) => ({ value: l.id, label: l.name }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Word polarity">
              {(['positive', 'neutral', 'negative'] as const).map((pol) => {
                const active = activeItem.polarity === pol;
                return (
                  <button
                    key={pol}
                    type="button"
                    onClick={() => updateActiveItem({ polarity: pol })}
                    className={`min-h-11 rounded-lg px-3 text-xs font-semibold border transition-colors ${
                      active
                        ? pol === 'positive'
                          ? 'bg-positive text-white border-positive'
                          : pol === 'negative'
                            ? 'bg-negative text-white border-negative'
                            : 'bg-foreground text-white border-foreground'
                        : pol === 'positive'
                          ? 'bg-card text-positive border-positive/30 hover:bg-positive/10'
                          : pol === 'negative'
                            ? 'bg-card text-negative border-negative/30 hover:bg-negative/10'
                            : 'bg-card text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {BOX_LABEL_TEXT[pol]}
                  </button>
                );
              })}
            </div>
            <button type="submit" disabled={isPending} className="btn min-h-11">
              {isPending
                ? 'Saving...'
                : stagedItems.length === 1
                  ? 'Save 1 word'
                  : `Save ${stagedItems.length} words`}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Click more words in the comment to keep adding with {BOX_LABEL_TEXT[stickyPolarity]} ·{' '}
            {langById.get(effectiveStickyLangId) ?? 'current language'}, then click Save once.
          </p>
        </form>
      )}

      {/* Action footer */}
      {comment.id && mode === 'dean' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Verify comment sentiment">
            {(['positive', 'neutral', 'negative'] as const).map((pol) => {
              const active = currentLabel === pol;
              const activeBtn =
                pol === 'positive'
                  ? 'bg-positive text-white border-positive'
                  : pol === 'negative'
                    ? 'bg-negative text-white border-negative'
                    : 'bg-foreground text-white border-foreground';
              const idleBtn =
                pol === 'positive'
                  ? 'bg-card text-positive border-positive/30 hover:bg-positive/10'
                  : pol === 'negative'
                    ? 'bg-card text-negative border-negative/30 hover:bg-negative/10'
                    : 'bg-card text-foreground border-border hover:bg-muted';
              return (
                <button
                  key={pol}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleDeanReview(pol)}
                  className={`min-h-11 rounded-lg px-3 text-xs font-semibold border transition-colors ${
                    active ? activeBtn : idleBtn
                  }`}
                >
                  {active && reviewedAt ? `Verified ${LABEL_TEXT[pol]}` : LABEL_TEXT[pol]}
                </button>
              );
            })}
          </div>
          {dictionary && dictionary.languages.length > 0 && !activeItem && (
            <span className="text-[11px] text-muted-foreground">
              Click words above to tag multiple terms, then Save once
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
                  className={`min-h-11 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    pol === 'positive'
                      ? 'bg-card text-positive border-positive/30 hover:bg-positive/10'
                      : pol === 'negative'
                        ? 'bg-card text-negative border-negative/30 hover:bg-negative/10'
                        : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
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
        <p role="status" className={`text-xs font-medium ${toneTextClass(feedback.tone)}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}
