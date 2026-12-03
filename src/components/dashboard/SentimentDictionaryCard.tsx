'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  addSentimentLanguage,
  deleteSentimentTerm,
  saveSentimentTerm,
} from '@/lib/actions/sentiment';
import { CommentReviewCard } from '@/components/dashboard/CommentReviewCard';
import { ButtonContent, SpinnerIcon } from '@/components/LoadingSkeletons';
import type {
  DeanCommentQueueRow,
  SentimentDictionary,
  SentimentLabel,
  SentimentTerm,
} from '@/lib/types';

const BOXES: { polarity: SentimentLabel; title: string; dotClass: string; badgeClass: string }[] = [
  {
    polarity: 'positive',
    title: 'Positive words',
    dotClass: 'bg-positive',
    badgeClass: 'bg-tint-sage text-positive border-tint-sage-border',
  },
  {
    polarity: 'neutral',
    title: 'Neutral words',
    dotClass: 'bg-zinc-500',
    badgeClass: 'bg-card text-foreground border-border',
  },
  {
    polarity: 'negative',
    title: 'Negative words',
    dotClass: 'bg-negative',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
];

export function SentimentDictionaryCard({
  initialDictionary,
  queueComments,
}: {
  initialDictionary: SentimentDictionary;
  queueComments: DeanCommentQueueRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [selectedLangId, setSelectedLangId] = useState<string>(
    initialDictionary.languages[0]?.id ?? '',
  );
  const [newLangName, setNewLangName] = useState('');
  const [wordFilter, setWordFilter] = useState('');
  const [draftTerm, setDraftTerm] = useState<Record<SentimentLabel, string>>({
    positive: '',
    neutral: '',
    negative: '',
  });
  const [dictStatus, setDictStatus] = useState<{ tone: 'positive' | 'neutral' | 'negative' | 'err'; text: string } | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | 'flagged' | 'unreviewed'>('all');

  const languages = initialDictionary.languages;
  const terms = useMemo(
    () => initialDictionary.terms.filter((t) => !removedIds.has(t.id)),
    [initialDictionary.terms, removedIds],
  );

  const activeLang =
    languages.find((l) => l.id === selectedLangId) ?? languages[0] ?? null;

  const currentDict: SentimentDictionary = useMemo(
    () => ({ languages, terms }),
    [languages, terms],
  );

  const countByLang = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of terms) map.set(t.language_id, (map.get(t.language_id) ?? 0) + 1);
    return map;
  }, [terms]);

  const termsInActiveLang = useMemo(() => {
    if (!activeLang) return [];
    const q = wordFilter.trim().toLowerCase();
    return terms.filter(
      (t) => t.language_id === activeLang.id && (!q || t.term.toLowerCase().includes(q)),
    );
  }, [terms, activeLang, wordFilter]);

  const flaggedCount = useMemo(
    () => queueComments.filter((c) => c.suggested_label != null && !c.reviewed_at).length,
    [queueComments],
  );
  const unreviewedCount = useMemo(
    () => queueComments.filter((c) => !c.reviewed_at).length,
    [queueComments],
  );

  const visibleQueue = useMemo(() => {
    if (queueFilter === 'flagged') {
      return queueComments.filter((c) => c.suggested_label != null && !c.reviewed_at);
    }
    if (queueFilter === 'unreviewed') {
      return queueComments.filter((c) => !c.reviewed_at);
    }
    return queueComments;
  }, [queueComments, queueFilter]);

  const handleAddLanguage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLangName.trim().replace(/\s+/g, ' ');
    if (!clean || isPending) return;
    setDictStatus(null);
    setPendingAction('lang');
    startTransition(async () => {
      try {
        const res = await addSentimentLanguage(clean);
        if (res.error) {
          setDictStatus({ tone: 'err', text: res.error });
          return;
        }
        setNewLangName('');
        setDictStatus({ tone: 'neutral', text: `${clean} language section added.` });
        router.refresh();
      } finally {
        setPendingAction(null);
      }
    });
  };

  const handleAddTerm = (polarity: SentimentLabel) => (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLang || isPending) return;
    const clean = draftTerm[polarity].trim().toLowerCase().replace(/\s+/g, ' ');
    if (!clean) return;
    setDictStatus(null);
    setPendingAction(`add:${polarity}`);
    startTransition(async () => {
      try {
        const res = await saveSentimentTerm({
          languageId: activeLang.id,
          term: clean,
          polarity,
        });
        if (res.error) {
          setDictStatus({ tone: 'err', text: res.error });
          return;
        }
        setDraftTerm((prev) => ({ ...prev, [polarity]: '' }));
        setDictStatus({ tone: polarity, text: `Added "${clean}" to ${activeLang.name} (${polarity}).` });
        router.refresh();
      } finally {
        setPendingAction(null);
      }
    });
  };

  const handleRemoveTerm = (termRow: SentimentTerm) => {
    if (isPending) return;
    setDictStatus(null);
    setPendingAction(`del:${termRow.id}`);
    startTransition(async () => {
      try {
        const res = await deleteSentimentTerm(termRow.id);
        if (res.error) {
          setDictStatus({ tone: 'err', text: res.error });
          return;
        }
        setRemovedIds((prev) => new Set(prev).add(termRow.id));
        setDictStatus({ tone: termRow.polarity, text: `Removed "${termRow.term}".` });
        router.refresh();
      } finally {
        setPendingAction(null);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Dictionary card */}
      <section className="card space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Multilingual Sentiment Dictionary
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Organize words and phrases by language. New and unreviewed comments are scored using these active lists.
            </p>
          </div>
          <form onSubmit={handleAddLanguage} className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <label htmlFor="new-sentiment-lang" className="sr-only">
              New language section
            </label>
            <input
              id="new-sentiment-lang"
              type="text"
              value={newLangName}
              onChange={(e) => setNewLangName(e.target.value)}
              placeholder="e.g. Maguindanaon"
              className="input min-h-11 min-w-0 w-full sm:w-52"
            />
            <button type="submit" disabled={isPending} className="btn-outline min-h-11 shrink-0 font-semibold">
              <ButtonContent busy={isPending && pendingAction === 'lang'} busyLabel="Adding…">+ Add language</ButtonContent>
            </button>
          </form>
        </div>

        {/* Language tabs + quick search */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Dictionary languages">
            {languages.map((lang) => {
              const active = activeLang?.id === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedLangId(lang.id)}
                  className={`min-h-11 rounded-xl px-3.5 text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/50 text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {lang.name}{' '}
                  <span className="ml-1 opacity-80 tabular-nums">({countByLang.get(lang.id) ?? 0})</span>
                </button>
              );
            })}
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="dict-word-search" className="sr-only">
              Filter words in {activeLang?.name ?? 'language'}
            </label>
            <input
              id="dict-word-search"
              type="search"
              value={wordFilter}
              onChange={(e) => setWordFilter(e.target.value)}
              placeholder={`Search words in ${activeLang?.name ?? 'language'}...`}
              className="input min-h-11"
            />
          </div>
        </div>

        <div className="min-h-5 flex items-center">
          {dictStatus && (
            <p
              role="status"
              className={`text-xs font-medium ${
                dictStatus.tone === 'err' || dictStatus.tone === 'negative'
                  ? 'text-red-700'
                  : dictStatus.tone === 'positive'
                    ? 'text-positive'
                    : 'text-foreground'
              }`}
            >
              {dictStatus.text}
            </p>
          )}
        </div>

        {/* Three side-by-side boxes: Positive / Neutral / Negative */}
        {activeLang ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {BOXES.map((box) => {
              const boxTerms = termsInActiveLang.filter((t) => t.polarity === box.polarity);
              return (
                <div
                  key={box.polarity}
                  className="rounded-2xl border border-border bg-muted/30 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${box.dotClass}`} />
                      <h3 className="text-sm font-semibold text-foreground">{box.title}</h3>
                    </div>
                    <span className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {boxTerms.length}
                    </span>
                  </div>

                  <form onSubmit={handleAddTerm(box.polarity)} className="flex items-center gap-2">
                    <label htmlFor={`add-${box.polarity}`} className="sr-only">
                      Add {box.polarity} word or phrase to {activeLang.name}
                    </label>
                    <input
                      id={`add-${box.polarity}`}
                      type="text"
                      value={draftTerm[box.polarity]}
                      onChange={(e) =>
                        setDraftTerm((prev) => ({ ...prev, [box.polarity]: e.target.value }))
                      }
                      placeholder="Word or phrase…"
                      className="input min-h-11 min-w-0 flex-1 bg-card"
                    />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="min-h-11 shrink-0 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <ButtonContent busy={isPending && pendingAction === `add:${box.polarity}`} busyLabel="Adding…">Add</ButtonContent>
                    </button>
                  </form>

                  <div className="h-60 sm:h-72 overflow-y-auto pr-2 flex flex-wrap gap-1.5 content-start">
                    {boxTerms.map((t) => (
                      <span
                        key={t.id}
                        className={`inline-flex max-w-full items-center gap-1 rounded-lg border pl-2.5 pr-1 py-1 text-xs font-medium ${box.badgeClass}`}
                      >
                        <span className="truncate">{t.term}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTerm(t)}
                          disabled={isPending}
                          aria-label={`Remove ${t.term} from ${activeLang.name} ${box.polarity}`}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs opacity-80 hover:opacity-100 hover:bg-black/10 transition-colors"
                        >
                          {isPending && pendingAction === `del:${t.id}` ? (
                            <SpinnerIcon className="h-3 w-3" />
                          ) : (
                            '×'
                          )}
                        </button>
                      </span>
                    ))}
                    {boxTerms.length === 0 && (
                      <p className="text-xs text-zinc-600 py-3">
                        {wordFilter.trim()
                          ? 'No matching words in this box.'
                          : `No ${box.polarity} terms in ${activeLang.name} yet.`}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Add a language section above to begin.</p>
        )}
      </section>

      {/* Dean Whole-Comment Review + Click-a-Word Picker Queue */}
      <section className="card space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Comment Sentiment Review Queue ({queueComments.length})
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Confirm or correct each comment label, or click any unfamiliar word inside a comment to add it above.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/60 p-1">
            {(
              [
                ['all', `All (${queueComments.length})`],
                ['flagged', `Faculty flagged (${flaggedCount})`],
                ['unreviewed', `Needs review (${unreviewedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQueueFilter(key)}
                className={`min-h-11 sm:min-h-9 rounded-lg px-3 text-xs font-semibold border transition-colors ${
                  queueFilter === key
                    ? 'bg-card text-foreground border-border shadow-xs'
                    : 'bg-transparent text-zinc-600 border-transparent hover:text-foreground hover:bg-card/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {visibleQueue.map((c) => (
            <CommentReviewCard
              key={c.id}
              comment={c}
              mode="dean"
              dictionary={currentDict}
            />
          ))}
          {visibleQueue.length === 0 && (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {queueComments.length === 0
                ? 'No student comments submitted for this semester yet.'
                : 'No comments match this filter.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
