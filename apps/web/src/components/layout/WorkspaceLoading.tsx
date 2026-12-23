import React from 'react';
import { Sparkles } from 'lucide-react';

export const WorkspaceLoading: React.FC = () => (
  <div
    className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-5 py-8"
    role="status"
    aria-live="polite"
    aria-label="Loading workspace"
  >
    <div className="w-full max-w-[460px]">
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="me2-loading-orbit mb-4" aria-hidden="true">
          <span className="me2-loading-orbit__dot me2-loading-orbit__dot--one" />
          <span className="me2-loading-orbit__dot me2-loading-orbit__dot--two" />
          <span className="me2-loading-orbit__dot me2-loading-orbit__dot--three" />
          <div className="me2-loading-orbit__core">
            <Sparkles className="h-5 w-5 text-[var(--route-accent)]" />
          </div>
        </div>
        <p className="text-sm font-semibold text-[#F5F5F5]">
          Opening your workspace
        </p>
        <span className="mt-1 text-xs text-[#A2A2A2]">
          Getting the next view ready
        </span>
      </div>
      <div className="space-y-3" aria-hidden="true">
        <div className="me2-skeleton h-16 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3">
          <div className="me2-skeleton h-24 rounded-2xl" />
          <div className="me2-skeleton h-24 rounded-2xl" />
        </div>
        <div className="me2-skeleton h-12 rounded-2xl" />
      </div>
    </div>
  </div>
);
