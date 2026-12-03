'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { SoftSelect } from '@/components/SoftSelect';
import { ButtonContent } from '@/components/LoadingSkeletons';
import {
  reviewCommentSentiment,
  saveSentimentTermsBatch,
  suggestCommentSentiment,
} from '@/lib/actions/sentiment';
import { findMatchingWordIndexes, sliceWordPhrase, splitCommentSegments } from '@/lib/sentiment';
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
  if (label === 'positive') return 'bg-tint-sage text-positive border-tint-sage-border';
  if (label === 'negative') return 'bg-red-50 text-red-700 border-red-200';
  return 'bg-muted text-foreground border-border';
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
  const [pendingAction, setPendingAction] = useState<string | null>(null);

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
  const [clickedWord, setClickedWord] = useState<{ segIdx: number; term: string } | null>(null);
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

  // Fast lookup so already-known words and saved multi-word phrases underline inside comments
  const knownTermMap = useMemo(() => {
    const map = new Map<string, { polarity: SentimentLabel; languageName: string; languageId: string; term: string }>();
    if (!dictionary) return map;
    for (const t of dictionary.terms) {
      map.set(t.term.toLowerCase(), {
        polarity: t.polarity,
        languageName: langById.get(t.language_id) ?? 'Custom',
        languageId: t.language_id,
        term: t.term.toLowerCase(),
      });
    }
    return map;
  }, [dictionary, langById]);

  const knownBySegIdx = useMemo(() => {
    const map = new Map<number, { polarity: SentimentLabel; languageName: string; languageId: string; term: string }>();
    if (!dictionary) return map;
    // Apply single words first so multi-word phrases override individual tokens
    const ordered = [...dictionary.terms].sort(
      (a, b) => a.term.trim().split(/\s+/).length - b.term.trim().split(/\s+/).length,
    );
    for (const t of ordered) {
      const info = {
        polarity: t.polarity,
        languageName: langById.get(t.language_id) ?? 'Custom',
        languageId: t.language_id,
        term: t.term.toLowerCase(),
      };
      for (const idx of findMatchingWordIndexes(segments, wordIndexes, t.term)) {
        map.set(idx, info);
      }
    }
    return map;
  }, [dictionary, langById, segments, wordIndexes]);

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

  const handleWordClick = (segIdx: number, shiftKey = false) => {
    if (mode !== 'dean' || !dictionary || dictionary.languages.length === 0) return;
    const seg = segments[segIdx];
    if (!seg?.isWord) return;
    setFeedback(null);

    if (shiftKey && activeItem) {
      const posAnchor = wordIndexes.indexOf(activeItem.segIdx);
      const anchorEndSeg =
        posAnchor >= 0
          ? wordIndexes[Math.min(wordIndexes.length - 1, posAnchor + activeItem.spanCount - 1)]
          : activeItem.segIdx;
      const fromSeg = segIdx < activeItem.segIdx ? segIdx : activeItem.segIdx;
      const toSeg = segIdx > anchorEndSeg ? segIdx : anchorEndSeg;
      const joined = sliceWordPhrase(segments, wordIndexes, fromSeg, toSeg);
      if (joined) {
        const covered = new Set(findMatchingWordIndexes(segments, wordIndexes, joined.term));
        setStagedItems((prev) =>
          prev
            .filter((item) => item.key === activeItem.key || !covered.has(item.segIdx))
            .map((item) =>
              item.key === activeItem.key
                ? { ...item, segIdx: joined.segIdx, spanCount: joined.spanCount, term: joined.term }
                : item,
            ),
        );
        return;
      }
    }

    const existingStaged =
      stagedItems.find((item) => item.term.trim().toLowerCase() === seg.normalized) ??
      stagedBySegIdx.get(segIdx);
    setClickedWord({ segIdx, term: seg.normalized });
    if (existingStaged) {
      setActiveKey(existingStaged.key);
      return;
    }

    const known = knownBySegIdx.get(segIdx) ?? knownTermMap.get(seg.normalized);
    // Keep sticky polarity for rapid tagging, but preserve a known word's existing language so we update in-place instead of duplicating across languages.
    const nextPolarity = stagedItems.length > 0 ? stickyPolarity : (known?.polarity ?? stickyPolarity);
    const nextLangId = known?.languageId ?? effectiveStickyLangId;
    const initialTerm = known?.term ?? seg.normalized;
    const initialSpan = Math.max(1, initialTerm.trim().split(/\s+/).length);
    const key = `${segIdx}:${initialTerm}`;
    setStagedItems((prev) => [
      ...prev,
      {
        key,
        segIdx,
        spanCount: initialSpan,
        term: initialTerm,
        polarity: nextPolarity,
        languageId: nextLangId,
      },
    ]);
    setActiveKey(key);
    setStickyPolarity(nextPolarity);
    setStickyLangId(nextLangId);
  };

  const canTagClickedAlone = Boolean(
    activeItem &&
      clickedWord &&
      activeItem.term.trim().toLowerCase() !== clickedWord.term &&
      !stagedItems.some((item) => item.term.trim().toLowerCase() === clickedWord.term),
  );

  const stageClickedWordAlone = () => {
    if (!activeItem || !clickedWord) return;
    const singleKnown = knownTermMap.get(clickedWord.term);
    const nextPolarity = singleKnown?.polarity ?? stickyPolarity;
    const nextLangId = singleKnown?.languageId ?? effectiveStickyLangId;
    const singleItem: StagedWordItem = {
      key: `${clickedWord.segIdx}:${clickedWord.term}`,
      segIdx: clickedWord.segIdx,
      spanCount: 1,
      term: clickedWord.term,
      polarity: nextPolarity,
      languageId: nextLangId,
    };
    const activeKnown = knownTermMap.get(activeItem.term.trim().toLowerCase());
    const activeIsUneditedSavedPhrase = Boolean(
      stagedItems.length === 1 &&
        activeKnown &&
        activeKnown.polarity === activeItem.polarity &&
        activeKnown.languageId === activeItem.languageId,
    );
    setStagedItems((prev) => (activeIsUneditedSavedPhrase ? [singleItem] : [...prev, singleItem]));
    setActiveKey(singleItem.key);
    setStickyPolarity(nextPolarity);
    setStickyLangId(nextLangId);
    setClickedWord(null);
  };

  const updateActiveItem = (
    patch: Partial<Pick<StagedWordItem, 'segIdx' | 'term' | 'polarity' | 'languageId' | 'spanCount'>>,
  ) => {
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

  const extendPhrase = (direction: 'prev' | 'next') => {
    if (!activeItem) return;
    const posInWords = wordIndexes.indexOf(activeItem.segIdx);
    if (posInWords < 0) return;
    const endPos = Math.min(wordIndexes.length - 1, posInWords + activeItem.spanCount - 1);
    const nextStartPos = direction === 'prev' ? posInWords - 1 : posInWords;
    const nextEndPos = direction === 'next' ? endPos + 1 : endPos;
    if (nextStartPos < 0 || nextEndPos >= wordIndexes.length) return;
    const phrase = sliceWordPhrase(segments, wordIndexes, wordIndexes[nextStartPos], wordIndexes[nextEndPos]);
    if (!phrase) return;
    const covered = new Set(findMatchingWordIndexes(segments, wordIndexes, phrase.term));
    setStagedItems((prev) =>
      prev
        .filter((item) => item.key === activeItem.key || !covered.has(item.segIdx))
        .map((item) =>
          item.key === activeItem.key
            ? { ...item, segIdx: phrase.segIdx, spanCount: phrase.spanCount, term: phrase.term }
            : item,
        ),
    );
  };

  const joinedStagedPreview = useMemo(() => {
    if (stagedItems.length < 2) return '';
    return [...stagedItems]
      .sort((a, b) => a.segIdx - b.segIdx)
      .map((item) => item.term.trim())
      .filter(Boolean)
      .join(' ');
  }, [stagedItems]);

  const joinStagedItems = () => {
    if (stagedItems.length < 2 || !activeItem) return;
    const ordered = [...stagedItems].sort((a, b) => a.segIdx - b.segIdx);
    const combinedTerm = ordered
      .map((item) => item.term.trim())
      .filter(Boolean)
      .join(' ');
    if (!combinedTerm) return;
    const first = ordered[0];
    const joinedItem: StagedWordItem = {
      key: first.key,
      segIdx: first.segIdx,
      spanCount: Math.max(1, combinedTerm.split(/\s+/).length),
      term: combinedTerm,
      polarity: activeItem.polarity,
      languageId: activeItem.languageId,
    };
    setStagedItems([joinedItem]);
    setActiveKey(joinedItem.key);
  };

  const handleDeanReview = (target: SentimentLabel) => {
    if (!comment.id || isPending) return;
    setFeedback(null);
    setPendingAction(`review:${target}`);
    startTransition(async () => {
      try {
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
      } finally {
        setPendingAction(null);
      }
    });
  };

  const handleFacultySuggest = (target: SentimentLabel) => {
    if (!comment.id || isPending) return;
    setFeedback(null);
    setPendingAction(`suggest:${target}`);
    startTransition(async () => {
      try {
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
      } finally {
        setPendingAction(null);
      }
    });
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (stagedItems.length === 0 || isPending) return;
    setFeedback(null);
    setPendingAction('save');
    const snapshot = stagedItems.map((item) => ({
      languageId: item.languageId || fallbackLangId,
      term: item.term.trim().toLowerCase().replace(/\s+/g, ' '),
      polarity: item.polarity,
    }));
    startTransition(async () => {
      try {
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
        setClickedWord(null);
        setFeedback({ tone: feedbackTone, text: summary });
        for (const s of snapshot) onTermAdded?.(s.languageId, s.term, s.polarity);
        router.refresh();
      } finally {
        setPendingAction(null);
      }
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
      <p className="text-sm text-foreground leading-7">
        {mode === 'dean' && dictionary && dictionary.languages.length > 0
          ? segments.map((seg, idx) => {
              if (!seg.isWord) return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
              const staged = stagedBySegIdx.get(idx);
              const known = knownBySegIdx.get(idx);
              const polarity = staged?.polarity ?? known?.polarity ?? null;
              const isFocused = staged != null && staged.key === activeItem?.key;

              const polarityClasses = staged
                ? polarity === 'positive'
                  ? 'border border-tint-sage-border bg-tint-sage text-positive'
                  : polarity === 'negative'
                    ? 'border border-red-300 bg-red-50 text-red-700'
                    : 'border border-border bg-muted text-foreground'
                : polarity === 'positive'
                  ? 'underline decoration-positive/60 decoration-1 underline-offset-2 bg-tint-sage text-positive'
                  : polarity === 'negative'
                    ? 'underline decoration-red-400 decoration-1 underline-offset-2 bg-red-50 text-red-700'
                    : polarity === 'neutral'
                      ? 'underline decoration-zinc-400 decoration-1 underline-offset-2 bg-muted text-foreground'
                      : 'hover:underline hover:decoration-primary/50 underline-offset-2 hover:bg-muted';

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => handleWordClick(idx, e.shiftKey)}
                  title={
                    staged
                      ? `Staged: ${BOX_LABEL_TEXT[staged.polarity]} (${langById.get(staged.languageId) ?? ''}) · Shift+click another word to join phrase`
                      : known
                        ? `${known.languageName} · ${BOX_LABEL_TEXT[known.polarity]} (click to update)`
                        : 'Click word to queue · Shift+click another word to join phrase'
                  }
                  className={`inline rounded-md px-1 py-0.5 transition-colors cursor-pointer ${polarityClasses} ${
                    isFocused ? 'ring-2 ring-primary ring-offset-1 font-semibold' : staged ? 'font-medium' : ''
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
          data-staging-form="true"
          className="@container rounded-xl border border-border bg-muted/50 p-3.5 space-y-3"
        >
          <div className="flex flex-col gap-2 @md:flex-row @md:items-center @md:justify-between">
            <span className="text-xs font-semibold text-foreground">
              Add word or phrase to sentiment dictionary ({stagedItems.length} queued)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {canTagClickedAlone && clickedWord && (
                <button
                  type="button"
                  onClick={stageClickedWordAlone}
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  Tag &ldquo;{clickedWord.term}&rdquo; alone
                </button>
              )}
              {stagedItems.length >= 2 && joinedStagedPreview && (
                <button
                  type="button"
                  onClick={joinStagedItems}
                  title={`Join into "${joinedStagedPreview}"`}
                  className="inline-flex min-h-11 sm:min-h-9 max-w-full items-center rounded-lg border border-primary/40 bg-tint-maroon px-2.5 text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors"
                >
                  <span className="truncate">
                    Join {stagedItems.length} into &ldquo;{joinedStagedPreview}&rdquo;
                  </span>
                </button>
              )}
              {wordIndexes.indexOf(activeItem.segIdx) > 0 && (
                <button
                  type="button"
                  onClick={() => extendPhrase('prev')}
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                >
                  + Prev word
                </button>
              )}
              {(() => {
                const pos = wordIndexes.indexOf(activeItem.segIdx);
                return pos >= 0 && pos + activeItem.spanCount < wordIndexes.length;
              })() && (
                <button
                  type="button"
                  onClick={() => extendPhrase('next')}
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                >
                  + Next word
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStagedItems([]);
                  setActiveKey(null);
                  setClickedWord(null);
                }}
                className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-zinc-600 hover:bg-muted hover:text-foreground transition-colors"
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
                  ? 'bg-tint-sage text-positive border-tint-sage-border'
                  : item.polarity === 'negative'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-card text-foreground border-border';
              return (
                <span
                  key={item.key}
                  className={`inline-flex max-w-full items-center gap-1 rounded-lg border pl-2.5 pr-1 py-1 text-xs font-medium ${pillTone} ${
                    isFocused ? 'ring-2 ring-primary ring-offset-1' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveKey(item.key)}
                    className="min-w-0 truncate cursor-pointer text-left hover:underline"
                  >
                    {item.term} · {BOX_LABEL_TEXT[item.polarity]} ({langById.get(item.languageId) ?? ''})
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStagedItem(item.key)}
                    aria-label={`Remove ${item.term} from staged words`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-80 hover:opacity-100 hover:bg-black/10 transition-colors"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 @md:grid-cols-2 items-end">
            <div className="min-w-0">
              <label className="label" htmlFor={`word-input-${comment.id ?? 'row'}`}>
                Selected word or phrase
              </label>
              <input
                id={`word-input-${comment.id ?? 'row'}`}
                type="text"
                value={activeItem.term}
                onChange={(e) => updateActiveItem({ term: e.target.value })}
                required
                className="input min-w-0 bg-card"
                placeholder="e.g. mapia"
              />
            </div>
            <div className="min-w-0">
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

          <div className="flex flex-col gap-2.5 @md:flex-row @md:items-end @md:justify-between">
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
                Word polarity
              </span>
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
                            ? 'bg-card text-positive border-tint-sage-border hover:bg-tint-sage'
                            : pol === 'negative'
                              ? 'bg-card text-red-700 border-red-200 hover:bg-red-50'
                              : 'bg-card text-foreground border-border hover:bg-muted'
                      }`}
                    >
                      {BOX_LABEL_TEXT[pol]}
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="submit" disabled={isPending} className="btn min-h-11 w-full @md:w-auto inline-flex items-center justify-center gap-1.5">
              <ButtonContent busy={isPending && pendingAction === 'save'} busyLabel="Saving…">
                {stagedItems.length === 1
                  ? activeItem.spanCount > 1
                    ? 'Save 1 phrase'
                    : 'Save 1 word'
                  : `Save ${stagedItems.length} entries`}
              </ButtonContent>
            </button>
          </div>
          <p className="text-[11px] text-zinc-600">
            Click words to queue · Shift+click or Join to combine words into a phrase.
          </p>
        </form>
      )}

      {/* Action footer */}
      {comment.id && mode === 'dean' && (
        <div className="flex flex-wrap items-end justify-between gap-2 pt-2 border-t border-border">
          <div className="space-y-1">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
              Comment verdict
            </span>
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
                  ? 'bg-card text-positive border-tint-sage-border hover:bg-tint-sage'
                  : pol === 'negative'
                    ? 'bg-card text-red-700 border-red-200 hover:bg-red-50'
                    : 'bg-card text-foreground border-border hover:bg-muted';
              return (
                <button
                  key={pol}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleDeanReview(pol)}
                  className={`min-h-11 rounded-lg px-3 text-xs font-semibold border transition-colors inline-flex items-center justify-center gap-1.5 ${
                    active ? activeBtn : idleBtn
                  }`}
                >
                  <ButtonContent busy={isPending && pendingAction === `review:${pol}`} busyLabel="Saving…">
                    {active && reviewedAt ? `Verified ${LABEL_TEXT[pol]}` : LABEL_TEXT[pol]}
                  </ButtonContent>
                </button>
              );
            })}
            </div>
          </div>
          {feedback ? (
            <p role="status" className={`text-xs font-medium ${toneTextClass(feedback.tone)}`}>
              {feedback.text}
            </p>
          ) : (
            dictionary &&
            dictionary.languages.length > 0 &&
            !activeItem && (
              <span className="text-[11px] text-muted-foreground">
                Click words above to tag terms for the dictionary
              </span>
            )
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
                  className={`min-h-11 rounded-lg border px-3 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                    pol === 'positive'
                      ? 'bg-card text-positive border-tint-sage-border hover:bg-tint-sage'
                      : pol === 'negative'
                        ? 'bg-card text-red-700 border-red-200 hover:bg-red-50'
                        : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  <ButtonContent busy={isPending && pendingAction === `suggest:${pol}`} busyLabel="Sending…">
                    {`Suggest ${LABEL_TEXT[pol]}`}
                  </ButtonContent>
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
          {feedback && (
            <p role="status" className={`text-xs font-medium ${toneTextClass(feedback.tone)}`}>
              {feedback.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
