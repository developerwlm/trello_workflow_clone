export const POSITION_STEP = 1000;
export const MIN_POSITION_GAP = 0.001;

export function getNextPosition(sortedItems = []) {
  if (!sortedItems.length) {
    return POSITION_STEP;
  }
  const maxPos = sortedItems.reduce(
    (max, item) => (typeof item.position === 'number' && item.position > max ? item.position : max),
    0
  );
  return maxPos + POSITION_STEP;
}

/**
 * Computes numeric midpoint position for inserting at `targetIndex`
 * inside `orderedSiblings` (already excluding the moving item).
 */
export function computeTargetPosition(orderedSiblings, targetIndex) {
  const count = orderedSiblings.length;
  const clampedIndex = Math.max(0, Math.min(targetIndex, count));

  if (count === 0) {
    return { position: POSITION_STEP, needsRebalance: false };
  }

  const prev = clampedIndex > 0 ? orderedSiblings[clampedIndex - 1] : null;
  const next = clampedIndex < count ? orderedSiblings[clampedIndex] : null;

  let position;
  if (!prev && next) {
    position = next.position / 2;
  } else if (prev && !next) {
    position = prev.position + POSITION_STEP;
  } else {
    position = (prev.position + next.position) / 2;
  }

  const gapPrev = prev ? Math.abs(position - prev.position) : Infinity;
  const gapNext = next ? Math.abs(next.position - position) : Infinity;
  const needsRebalance =
    !Number.isFinite(position) ||
    position <= MIN_POSITION_GAP ||
    gapPrev < MIN_POSITION_GAP ||
    gapNext < MIN_POSITION_GAP;

  return { position, needsRebalance };
}

export async function rebalancePositions(Model, filter, orderedIds = null) {
  let docs;
  if (Array.isArray(orderedIds) && orderedIds.length > 0) {
    const posMap = new Map(orderedIds.map((id, idx) => [String(id), (idx + 1) * POSITION_STEP]));
    const ops = orderedIds.map((id) => ({
      updateOne: {
        filter: { _id: id, ...filter },
        update: { $set: { position: posMap.get(String(id)) } },
      },
    }));
    if (ops.length > 0) {
      await Model.bulkWrite(ops);
    }
    return Model.find(filter).sort({ position: 1, _id: 1 });
  }

  docs = await Model.find(filter).sort({ position: 1, _id: 1 });
  if (docs.length === 0) return [];

  const ops = docs.map((doc, idx) => ({
    updateOne: {
      filter: { _id: doc._id },
      update: { $set: { position: (idx + 1) * POSITION_STEP } },
    },
  }));
  await Model.bulkWrite(ops);
  return Model.find(filter).sort({ position: 1, _id: 1 });
}
