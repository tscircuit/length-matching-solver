export const stretchToMinimumHeight = ({
  toothDepths,
  maximumToothDepths,
  minimumHeight,
}: {
  toothDepths: number[]
  maximumToothDepths: number[]
  minimumHeight: number
}): number[] | null => {
  const nonZeroDepths = toothDepths.filter((toothDepth) => toothDepth > 0)
  if (
    nonZeroDepths.length === 0 ||
    nonZeroDepths.every((toothDepth) => toothDepth >= minimumHeight)
  )
    return null
  const scale = minimumHeight / Math.min(...nonZeroDepths)
  const stretchedDepths = toothDepths.map((toothDepth) =>
    toothDepth === 0 ? 0 : toothDepth * scale,
  )
  if (
    stretchedDepths.some(
      (toothDepth, toothIndex) => toothDepth > maximumToothDepths[toothIndex]!,
    )
  )
    return null
  return stretchedDepths
}
