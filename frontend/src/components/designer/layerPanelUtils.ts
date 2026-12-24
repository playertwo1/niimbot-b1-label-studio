export function computeLayerDropReorder(
  nodeCount: number,
  draggedDisplayIndex: number,
  targetDisplayIndex: number,
  position: 'top' | 'bottom'
): { fromIndex: number; toIndex: number } | null {
  if (
    nodeCount < 2 ||
    draggedDisplayIndex < 0 ||
    draggedDisplayIndex >= nodeCount ||
    targetDisplayIndex < 0 ||
    targetDisplayIndex >= nodeCount ||
    draggedDisplayIndex === targetDisplayIndex
  ) {
    return null
  }

  const nextDisplayIndex =
    draggedDisplayIndex < targetDisplayIndex
      ? position === 'top'
        ? targetDisplayIndex - 1
        : targetDisplayIndex
      : position === 'top'
        ? targetDisplayIndex
        : targetDisplayIndex + 1

  if (nextDisplayIndex === draggedDisplayIndex || nextDisplayIndex < 0 || nextDisplayIndex >= nodeCount) {
    return null
  }

  return {
    fromIndex: nodeCount - 1 - draggedDisplayIndex,
    toIndex: nodeCount - 1 - nextDisplayIndex,
  }
}
