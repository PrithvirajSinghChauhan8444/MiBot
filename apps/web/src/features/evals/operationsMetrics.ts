import type { EvalOperationCategory, EvalPipelineSnapshot } from '../../types/evals';

export const OPERATION_CATEGORY_ORDER = [
  'memory',
  'agent',
  'tool',
  'mcp',
  'read',
  'write',
  'db_update',
  'model',
] as const;

export type OperationCategoryKey = (typeof OPERATION_CATEGORY_ORDER)[number];

const LABELS: Record<string, string> = {
  memory: 'Memory',
  agent: 'Agents',
  tool: 'Tools',
  mcp: 'MCP',
  read: 'Reads',
  write: 'Writes',
  db_update: 'DB updates',
  model: 'Models',
};

export function operationCategoryLabel(key: string): string {
  return LABELS[key] ?? key.replaceAll('_', ' ');
}

export function orderedOperationCategories(
  categories: Record<string, EvalOperationCategory>
): EvalOperationCategory[] {
  const ordered: EvalOperationCategory[] = [];
  const seen = new Set<string>();
  for (const key of OPERATION_CATEGORY_ORDER) {
    const category = categories[key];
    if (category) {
      ordered.push(category);
      seen.add(key);
    }
  }
  for (const key of Object.keys(categories)) {
    if (!seen.has(key)) ordered.push(categories[key]);
  }
  return ordered;
}

export function pipelineCategoryCount(
  pipeline: EvalPipelineSnapshot,
  category: string
): number {
  return pipeline.categories[category]?.count ?? 0;
}

export function pipelineCategoryDuration(
  pipeline: EvalPipelineSnapshot,
  category: string
): number {
  return pipeline.categories[category]?.durationMs ?? 0;
}

export function pipelineCategoryErrors(
  pipeline: EvalPipelineSnapshot,
  category: string
): number {
  return pipeline.categories[category]?.errors ?? 0;
}

export function pipelineBreakdownLabel(pipeline: EvalPipelineSnapshot): string {
  const parts = OPERATION_CATEGORY_ORDER.flatMap((key) => {
    const count = pipelineCategoryCount(pipeline, key);
    return count > 0 ? [`${key.replaceAll('_', ' ')} ${count}`] : [];
  });
  return parts.length > 0 ? parts.join(' · ') : 'no measured operations';
}

export function totalCategoryOperations(category: EvalOperationCategory | undefined): number {
  if (!category) return 0;
  return category.count;
}
