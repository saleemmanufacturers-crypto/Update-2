import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  X
} from 'lucide-react';
import type { AppUpdateEntry, UpdateGuideStep } from '../updatesRegistry';

interface WorkflowGuideBannerProps {
  update: AppUpdateEntry;
  isAcknowledged: boolean;
  onJumpStep: (step: UpdateGuideStep) => void;
  onOpenUpdatesPage: () => void;
  onMarkReadAndClose: (updateId: string) => void;
  onCloseGuidelines: () => void;
}

export const WorkflowGuideBanner: React.FC<WorkflowGuideBannerProps> = ({
  update,
  isAcknowledged,
  onJumpStep,
  onOpenUpdatesPage,
  onMarkReadAndClose,
  onCloseGuidelines
}) => {
  const [minimized, setMinimized] = useState(false);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});

  const completedCount = update.guideSteps.filter((_, idx) => Boolean(completedSteps[idx])).length;

  const toggleStepDone = (idx: number) => {
    setCompletedSteps(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <section
      aria-label="New update workflow guidelines"
      className="mb-5 bg-white border border-slatebrand-200 rounded-xl shadow-xs no-print"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-slatebrand-50 text-slatebrand-700 border border-slatebrand-100 shrink-0 mt-0.5">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span className="font-semibold text-slatebrand-700">Guided Walkthrough</span>
              <span aria-hidden="true">·</span>
              <span>Version {update.version}</span>
              <span aria-hidden="true">·</span>
              <span>
                {completedCount}/{update.guideSteps.length} steps checked
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
              {update.guideTitle}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(m => !m)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            {minimized ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show Steps</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Collapse</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCloseGuidelines}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            title="Close guidelines panel"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Guidelines</span>
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="px-4 sm:px-5 py-4 space-y-4">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {update.guideIntro}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {update.guideSteps.map((step, idx) => {
              const done = Boolean(completedSteps[idx]);
              return (
                <div
                  key={`${update.id}-guide-step-${idx}`}
                  className={`p-3.5 rounded-lg border transition-colors ${
                    done
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-slate-50/80 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleStepDone(idx)}
                      className="flex items-start gap-2.5 text-left flex-1 min-w-0 group"
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 tabular-nums border transition-colors ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-slate-300 text-slate-700 group-hover:border-slatebrand-500'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : `0${idx + 1}`}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-xs font-bold ${
                            done ? 'text-emerald-900 line-through' : 'text-slate-900'
                          }`}
                        >
                          {step.title}
                        </span>
                        <span className="block text-xs text-slate-600 mt-1 leading-relaxed">
                          {step.detail}
                        </span>
                      </span>
                    </button>
                  </div>

                  {step.actionLabel && step.targetRoute && (
                    <div className="mt-2.5 pl-7">
                      <button
                        type="button"
                        onClick={() => onJumpStep(step)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slatebrand-700 hover:text-slatebrand-900 underline-offset-2 hover:underline"
                      >
                        <span>{step.actionLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenUpdatesPage}
              className="text-xs font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline underline-offset-2"
            >
              View full What&apos;s New release notes
            </button>

            <div className="flex items-center gap-2">
              {!isAcknowledged && (
                <button
                  type="button"
                  onClick={() => onMarkReadAndClose(update.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Got It &amp; Close Guidelines</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCloseGuidelines}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
