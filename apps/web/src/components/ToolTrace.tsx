'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Wrench } from 'lucide-react';
import type { ToolTraceEntry } from '@/lib/agent';

export function ToolTrace({ tools }: { tools: ToolTraceEntry[] }) {
  const [open, setOpen] = useState(false);
  if (!tools || tools.length === 0) return null;

  const errorCount = tools.filter((t) => t.isError).length;

  return (
    <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--surface-muted)]/70 transition cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-muted)]">
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <Wrench className="h-3 w-3" />
          <span>
            {tools.length} tool call{tools.length > 1 ? 's' : ''}
            {errorCount > 0 ? ` (${errorCount} blocked/error)` : ''}
          </span>
        </span>
        <span className="text-[11px] text-[var(--ink-muted)]">
          {tools.reduce((sum, t) => sum + (t.durationMs ?? 0), 0)} ms
        </span>
      </button>

      {open && (
        <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {tools.map((t) => (
            <div key={t.id} className="p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono font-semibold text-[var(--ink)]">
                  <span>{t.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-sans font-semibold ${
                      t.isError
                        ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                        : 'bg-[var(--safe-soft)] text-[var(--safe)]'
                    }`}
                  >
                    {t.isError ? 'ERROR' : 'OK'}
                  </span>
                </div>
                <span className="text-[11px] text-[var(--ink-muted)]">{t.durationMs} ms</span>
              </div>
              <details className="group">
                <summary className="cursor-pointer text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)]">
                  Input / Output
                </summary>
                <div className="mt-1 space-y-1">
                  <pre className="rounded-lg bg-white border border-[var(--border)] p-2 overflow-x-auto text-[11px] leading-relaxed">
                    {JSON.stringify(t.input, null, 2)}
                  </pre>
                  {t.output !== undefined && (
                    <pre
                      className={`rounded-lg border p-2 overflow-x-auto text-[11px] leading-relaxed max-h-56 ${
                        t.isError
                          ? 'bg-[var(--danger-soft)] border-red-200 text-[var(--danger)]'
                          : 'bg-white border-[var(--border)]'
                      }`}
                    >
                      {JSON.stringify(t.output, null, 2)}
                    </pre>
                  )}
                </div>
              </details>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
