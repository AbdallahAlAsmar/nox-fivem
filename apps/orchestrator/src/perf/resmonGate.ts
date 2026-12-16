export interface ResmonSample {
  clientIdleMs: number;
  clientPeakMs: number;
  serverTickMs: number;
}

export interface ResmonGateResult {
  passed: boolean;
  violations: string[];
  suspectLines: Array<{ file: string; line: number; snippet: string }>;
  deltas: {
    clientIdleMs: number;
    clientPeakMs: number;
    serverTickMs: number;
  };
  summary: string;
}

const DEFAULT_BUDGETS = {
  maxClientIdleMs: 0.05,
  maxClientPeakMs: 0.50,
  maxServerTickMs: 2.00,
  maxIdleRegressionMs: 0.03,
};

/**
 * Evaluate before/after FiveM resmon timings against production frame-time
 * budgets and point directly at any Wait(0) loops in touched client scripts.
 */
export function evaluateResmonGate(
  before: ResmonSample,
  after: ResmonSample,
  touchedFiles: Array<{ path: string; content: string }> = [],
): ResmonGateResult {
  const deltas = {
    clientIdleMs: Number((after.clientIdleMs - before.clientIdleMs).toFixed(4)),
    clientPeakMs: Number((after.clientPeakMs - before.clientPeakMs).toFixed(4)),
    serverTickMs: Number((after.serverTickMs - before.serverTickMs).toFixed(4)),
  };

  const violations: string[] = [];
  if (after.clientIdleMs > DEFAULT_BUDGETS.maxClientIdleMs) {
    violations.push(
      `Client idle ${after.clientIdleMs.toFixed(3)}ms exceeds ${DEFAULT_BUDGETS.maxClientIdleMs.toFixed(2)}ms budget`,
    );
  }
  if (deltas.clientIdleMs > DEFAULT_BUDGETS.maxIdleRegressionMs) {
    violations.push(
      `Client idle regressed by +${deltas.clientIdleMs.toFixed(3)}ms (> +${DEFAULT_BUDGETS.maxIdleRegressionMs.toFixed(2)}ms threshold)`,
    );
  }
  if (after.clientPeakMs > DEFAULT_BUDGETS.maxClientPeakMs) {
    violations.push(
      `Client peak ${after.clientPeakMs.toFixed(3)}ms exceeds ${DEFAULT_BUDGETS.maxClientPeakMs.toFixed(2)}ms budget`,
    );
  }
  if (after.serverTickMs > DEFAULT_BUDGETS.maxServerTickMs) {
    violations.push(
      `Server tick ${after.serverTickMs.toFixed(3)}ms exceeds ${DEFAULT_BUDGETS.maxServerTickMs.toFixed(2)}ms budget`,
    );
  }

  const suspectLines: Array<{ file: string; line: number; snippet: string }> = [];
  for (const file of touchedFiles) {
    if (!file.path.toLowerCase().endsWith('.lua')) continue;
    file.content.split(/\r?\n/).forEach((raw, idx) => {
      if (/\b(?:Citizen\.)?Wait\(0\)/.test(raw)) {
        suspectLines.push({
          file: file.path,
          line: idx + 1,
          snippet: raw.trim().slice(0, 120),
        });
      }
    });
  }

  const passed = violations.length === 0;
  return {
    passed,
    violations,
    suspectLines,
    deltas,
    summary: passed
      ? `PASS — idle ${after.clientIdleMs.toFixed(3)}ms (Δ ${deltas.clientIdleMs >= 0 ? '+' : ''}${deltas.clientIdleMs.toFixed(3)}ms)`
      : `FAIL — ${violations.length} resmon regression(s): ${violations.join('; ')}`,
  };
}
