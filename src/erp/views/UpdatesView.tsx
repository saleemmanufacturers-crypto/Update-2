import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import {
  APP_UPDATES,
  type AppUpdateEntry,
  type UpdateCategory,
  type UpdateGuideStep
} from '../updatesRegistry';

interface UpdatesViewProps {
  acknowledgedIds: string[];
  closedGuideIds: string[];
  activeGuideId: string | null;
  onAcknowledgeUpdate: (updateId: string) => void;
  onAcknowledgeAll: () => void;
  onToggleInlineGuide: (updateId: string, open: boolean) => void;
  onLaunchScreenGuide: (update: AppUpdateEntry) => void;
  onJumpToFeature: (step: UpdateGuideStep, updateId?: string) => void;
}

type FilterOption = 'All' | 'Unread' | UpdateCategory;

const FILTER_OPTIONS: FilterOption[] = [
  'All',
  'Unread',
  'Production & Stock',
  'Sales & Ledgers',
  'Setup & Backup'
];

export const UpdatesView: React.FC<UpdatesViewProps> = ({
  acknowledgedIds,
  closedGuideIds,
  activeGuideId,
  onAcknowledgeUpdate,
  onAcknowledgeAll,
  onToggleInlineGuide,
  onLaunchScreenGuide,
  onJumpToFeature
}) => {
  const [filter, setFilter] = useState<FilterOption>('All');
  const [search, setSearch] = useState('');

  const unreadCount = useMemo(
    () => APP_UPDATES.filter(u => !acknowledgedIds.includes(u.id)).length,
    [acknowledgedIds]
  );

  const filteredUpdates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return APP_UPDATES.filter(upd => {
      if (filter === 'Unread' && acknowledgedIds.includes(upd.id)) return false;
      if (
        filter !== 'All' &&
        filter !== 'Unread' &&
        upd.category !== filter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        upd.title,
        upd.summary,
        upd.category,
        upd.version,
        ...upd.whatsNew,
        ...upd.guideSteps.map(s => `${s.title} ${s.detail}`)
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [filter, search, acknowledgedIds]);

  return (
    <div className="space-y-5">
      {/* Top Overview Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span className="font-semibold text-slatebrand-700">Release Notes &amp; Workflow Guides</span>
              <span aria-hidden="true">·</span>
              <span>{APP_UPDATES.length} total updates</span>
              <span aria-hidden="true">·</span>
              <span className={unreadCount > 0 ? 'font-semibold text-amber-700' : 'text-emerald-700 font-medium'}>
                {unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'All updates reviewed'}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              What&apos;s New in FoundryCast ERP
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
              Review every new capability and behavior change, open step-by-step instructions to work with any update on the live screen, or close guidelines anytime once you know the workflow.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-4 h-4 text-emerald-700" />
                <span>Mark All as Read ({unreadCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onLaunchScreenGuide(APP_UPDATES[0])}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              <span>Start Latest Update Guide</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {FILTER_OPTIONS.map(opt => {
              const active = filter === opt;
              const label =
                opt === 'Unread' && unreadCount > 0 ? `Unread (${unreadCount})` : opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFilter(opt)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search updates or guide steps..."
              className="w-full pl-9 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slatebrand-500 focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Empty Filter State */}
      {filteredUpdates.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Sparkles className="w-6 h-6 text-slate-400 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-900">
            {filter === 'Unread' ? 'No unread updates remaining' : 'No matching updates found'}
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {filter === 'Unread'
              ? 'You have reviewed all recent updates. Switch back to All to revisit any guide.'
              : 'Try clearing your search or choosing another category.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('All');
              setSearch('');
            }}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition-colors"
          >
            Show All Updates
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {filteredUpdates.map((upd, index) => {
            const isRead = acknowledgedIds.includes(upd.id);
            const isGuideClosed = closedGuideIds.includes(upd.id);
            const isGuideOnScreen = activeGuideId === upd.id;
            const isLatest = index === 0 && filter === 'All' && !search;

            return (
              <article
                key={upd.id}
                className={`bg-white border rounded-xl transition-colors ${
                  !isRead ? 'border-slatebrand-300' : 'border-slate-200'
                }`}
              >
                <div className="p-4 sm:p-5">
                  {/* Unboxed Metadata Header (Zero-Pill Rule) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span className="font-semibold text-slate-700">{upd.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>Version {upd.version}</span>
                      <span aria-hidden="true">·</span>
                      <span>{upd.category}</span>
                      <span aria-hidden="true">·</span>
                      {!isRead ? (
                        <span className="font-bold text-amber-700">New update</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Read</span>
                      )}
                      {isLatest && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slatebrand-700">Latest release</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => onAcknowledgeUpdate(upd.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Read</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleInlineGuide(upd.id, isGuideClosed)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                      >
                        {isGuideClosed ? (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>Open Guide</span>
                          </>
                        ) : (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Close Guide</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Title & Summary */}
                  <h3 className="text-base font-extrabold text-slate-900">
                    {upd.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    {upd.summary}
                  </p>

                  {/* What Changed List */}
                  <div className="mt-4">
                    <div className="text-xs font-bold text-slate-800 mb-2">
                      What Changed
                    </div>
                    <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700 marker:text-slatebrand-600">
                      {upd.whatsNew.map((point, pIdx) => (
                        <li key={`${upd.id}-change-${pIdx}`} className="leading-relaxed">
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Quick Feature Action Row */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLaunchScreenGuide(upd)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          {isGuideOnScreen
                            ? 'Open Module (Guide Active)'
                            : 'Open Module with Step-by-Step Guide'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onJumpToFeature(
                            {
                              title: upd.primaryActionLabel,
                              detail: '',
                              targetRoute: upd.primaryRoute,
                              targetSubTab: upd.primarySubTab,
                              targetProdSubTab: upd.primaryProdSubTab
                            },
                            upd.id
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <span>{upd.primaryActionLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {isGuideClosed && (
                      <button
                        type="button"
                        onClick={() => onToggleInlineGuide(upd.id, true)}
                        className="text-xs font-semibold text-slatebrand-700 hover:underline underline-offset-2"
                      >
                        Show inline instructions
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Closable Guidance Section */}
                {!isGuideClosed && (
                  <div className="border-t border-slate-200 bg-slate-50/70 px-4 sm:px-5 py-4 rounded-b-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          {upd.guideTitle}
                        </h4>
                        <p className="text-xs text-slate-600 mt-0.5">{upd.guideIntro}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleInlineGuide(upd.id, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Close Guidelines</span>
                      </button>
                    </div>

                    <ol className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {upd.guideSteps.map((step, sIdx) => (
                        <li
                          key={`${upd.id}-inline-step-${sIdx}`}
                          className="p-3 bg-white border border-slate-200 rounded-lg flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-900 tabular-nums">
                              0{sIdx + 1}. {step.title}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {step.detail}
                            </p>
                          </div>
                          {step.actionLabel && step.targetRoute && (
                            <div>
                              <button
                                type="button"
                                onClick={() => onJumpToFeature(step, upd.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline underline-offset-2"
                              >
                                <span>{step.actionLabel}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
