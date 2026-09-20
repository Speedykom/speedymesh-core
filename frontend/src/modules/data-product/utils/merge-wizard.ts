/**
 * Pure decision helpers for the merged-product wizard (add-merged.tsx).
 *
 * SPEED-1147 traced back to bugs from state the wizard trusted past the
 * point it was still true. The orphan-pipeline cleanup and its
 * product-reconciliation follow-up are both representable as pure
 * functions, tested below. The Wire gate itself (trusting a stored `wired`
 * flag instead of the pipeline's current state) has no pure decision left
 * to extract — the fix is a live `updatePipeline` re-check run from
 * add-merged.tsx itself, both when Next advances off the Wire step and
 * again right before Publish (so a step-header jump that skips Next can't
 * skip that either), so it isn't covered by any test here (zbidi/#1220
 * review).
 */

/**
 * Whether the pipeline already merged under `nextName` can be reused as-is
 * (the user stepped back and hit Merge again without changing the name) —
 * skips a redundant POST that would 409.
 */
export function isAlreadyMergedUnderThisName(
  savedPipelineName: string | null,
  nextName: string
): boolean {
  return savedPipelineName !== null && savedPipelineName === nextName;
}

/**
 * `savedPipelineName` is the name of the pipeline the wizard actually
 * merged and saved — set only on a successful merge, untouched by later
 * edits to the name field. Comparing it (rather than the live, already
 * renamed `pipelineData.name`) is what makes a rename detectable at all: by
 * the time a rename reaches this decision, the text field already holds the
 * new name, so anything derived from the field itself has already lost the
 * old one.
 *
 * `createdDataProductId` guards the case a rename can reach after the
 * product has already been created (e.g. `createProcess` failed right
 * after `createLightweightDataProduct` succeeded, leaving the wizard
 * unlocked with a real product on the backend). That product's
 * `data_pipeline` still points at `savedPipelineName` — deleting it there
 * would leave a live product referencing a pipeline that no longer exists,
 * so nothing is orphaned once a product has actually been created (SPEED-1147
 * review, zbidi/#1220).
 *
 * Returns the pipeline name that is about to become orphaned — every
 * reference to it is about to move to the new name — or null when nothing
 * needs cleaning up.
 */
export function resolveOrphanedPipelineName(
  savedPipelineName: string | null,
  nextName: string,
  createdDataProductId: string | null
): string | null {
  if (!savedPipelineName || savedPipelineName === nextName) return null;
  if (createdDataProductId) return null;
  return savedPipelineName;
}

/**
 * Whether the already-created product's own `data_pipeline` needs to be
 * patched before a retry of `createProcess` (add-merged.tsx's handleSubmit)
 * — true only once a product actually exists AND the pipeline it was
 * created against has since diverged from the one currently in formData
 * (a rename-and-remerge back on the Merge step, between the product being
 * created and a later retry). `createdDataProductPipelineName` is null
 * until a product is first created, so no product yet never needs
 * reconciling (SPEED-1147 review, zbidi/#1220 follow-up).
 */
export function pipelineReferenceIsStale(
  createdDataProductPipelineName: string | null,
  currentPipelineName: string
): boolean {
  return (
    createdDataProductPipelineName !== null &&
    createdDataProductPipelineName !== currentPipelineName
  );
}
