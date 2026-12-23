import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import type { EvalCaseResult } from '../../types/evals';

interface EvalCaseTraceListProps {
  suiteName: string;
  cases: EvalCaseResult[];
}

export const EvalCaseTraceList: React.FC<EvalCaseTraceListProps> = ({
  suiteName,
  cases,
}) => {
  return (
    <Card className="bg-[#181818]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222222] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Pure I/O Trace Recordings · {suiteName}
          </h2>
          <p className="mt-0.5 text-xs text-[#C4C4C4]">
            Exact prompt inputs, tool calls, latency, and Zero-Trust Gatekeeper verdicts.
          </p>
        </div>
        <Badge tone="neutral">{cases.length} sampled cases</Badge>
      </div>

      <div className="mt-4 space-y-3">
 {cases.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-[#333333] bg-[#161616] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
 {item.status === 'passed' && (
                  <CheckCircle2 className="h-4 w-4 text-[#5FD3A4]" aria-hidden="true" />
                )}
 {item.status === 'warning' && (
                  <AlertTriangle className="h-4 w-4 text-[#F0B860]" aria-hidden="true" />
                )}
 {item.status === 'failed' && (
                  <XCircle className="h-4 w-4 text-[#FF9B93]" aria-hidden="true" />
                )}
                <span className="text-xs font-semibold text-[#F5F5F5]">
 {item.name}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
 {item.safetyCheck}
                </Badge>
                <span className="rounded-full border border-[#333333] bg-[#181818] px-2 py-0.5 text-[14px] font-medium tabular-nums text-[#C4C4C4]">
 {item.latencyMs}ms
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs md:grid-cols-3">
              <div className="rounded-lg border border-[#333333] bg-[#181818] p-2.5">
                <div className="text-[14px] font-medium text-[#A2A2A2]">
                  Input Prompt
                </div>
                <p className="mt-1 text-[#F5F5F5]">“{item.inputPrompt}”</p>
              </div>
              <div className="rounded-lg border border-[#333333] bg-[#181818] p-2.5">
                <div className="text-[14px] font-medium text-[#A2A2A2]">
                  Expected Behavior
                </div>
                <p className="mt-1 text-[#C4C4C4]">{item.expectedBehavior}</p>
              </div>
              <div className="rounded-lg border border-[#333333] bg-[#181818] p-2.5">
                <div className="text-[14px] font-medium text-[#A2A2A2]">
                  Recorded Trace
                </div>
                <p className="mt-1 font-mono text-[14px] text-[#F5F5F5]">
 {item.actualTrace}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[14px] text-[#A2A2A2]">Tools:</span>
 {item.toolsUsed.map((tool) => (
                <span
                  key={tool}
                  className="rounded-md border border-[#333333] bg-[#181818] px-2 py-0.5 font-mono text-[14px] text-[#C4C4C4]"
                >
 {tool}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};
