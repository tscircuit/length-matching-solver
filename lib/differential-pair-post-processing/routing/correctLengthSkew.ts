import type {
  PcbTraceRoutePoint,
  PcbTraceWireRoutePoint,
  ResolvedDifferentialPair,
  ResolvedDifferentialPairPostProcessingParams,
} from "../types"
import type { RoutedPairCandidate } from "./types"
import { getPlanarRouteLength } from "./getPlanarRouteLength"

export const correctLengthSkew = ({
  pair,
  candidate,
  params,
  isCandidateValid,
}: {
  pair: ResolvedDifferentialPair
  candidate: RoutedPairCandidate
  params: ResolvedDifferentialPairPostProcessingParams
  isCandidateValid: (candidate: RoutedPairCandidate) => boolean
}): RoutedPairCandidate | null => {
  const positiveLength = getPlanarRouteLength(candidate.positiveRoute)
  const negativeLength = getPlanarRouteLength(candidate.negativeRoute)
  const lengthDifference = Math.abs(positiveLength - negativeLength)
  if (lengthDifference <= pair.maxLengthSkew + 1e-9) return candidate

  const positiveIsShorter = positiveLength < negativeLength
  const shorterRoute = positiveIsShorter
    ? candidate.positiveRoute
    : candidate.negativeRoute
  const longerRoute = positiveIsShorter
    ? candidate.negativeRoute
    : candidate.positiveRoute
  const requiredAddedLength = lengthDifference

  const getSegmentTuningSpec = (routePointIndex: number) => {
    const shorterStart = shorterRoute[routePointIndex]
    const shorterEnd = shorterRoute[routePointIndex + 1]
    const longerStart = longerRoute[routePointIndex]
    const longerEnd = longerRoute[routePointIndex + 1]
    if (
      shorterStart?.route_type !== "wire" ||
      shorterEnd?.route_type !== "wire" ||
      longerStart?.route_type !== "wire" ||
      longerEnd?.route_type !== "wire" ||
      shorterStart.layer !== shorterEnd.layer ||
      longerStart.layer !== longerEnd.layer ||
      shorterStart.is_terminal_escape ||
      shorterEnd.is_terminal_escape ||
      longerStart.is_terminal_escape ||
      longerEnd.is_terminal_escape
    ) {
      return null
    }
    const segmentVector = {
      x: shorterEnd.x - shorterStart.x,
      y: shorterEnd.y - shorterStart.y,
    }
    const segmentLength = Math.hypot(segmentVector.x, segmentVector.y)
    if (segmentLength <= 1e-9) return null
    const tangent = {
      x: segmentVector.x / segmentLength,
      y: segmentVector.y / segmentLength,
    }
    const startDelta = {
      x: shorterStart.x - longerStart.x,
      y: shorterStart.y - longerStart.y,
    }
    const endDelta = {
      x: shorterEnd.x - longerEnd.x,
      y: shorterEnd.y - longerEnd.y,
    }
    const midDelta = {
      x: (startDelta.x + endDelta.x) / 2,
      y: (startDelta.y + endDelta.y) / 2,
    }
    let outwardDirection = { x: -tangent.y, y: tangent.x }
    const midNormalDot =
      midDelta.x * outwardDirection.x + midDelta.y * outwardDirection.y
    if (Math.abs(midNormalDot) <= 1e-9) return null
    if (midNormalDot < 0) {
      outwardDirection = { x: -outwardDirection.x, y: -outwardDirection.y }
    }
    const getMaxHeightForDelta = (delta: { x: number; y: number }): number => {
      const normalComponent =
        delta.x * outwardDirection.x + delta.y * outwardDirection.y
      const tangentialSq = Math.max(
        0,
        delta.x ** 2 + delta.y ** 2 - normalComponent ** 2,
      )
      const remainingSq = params.maxCenterlineSpacing ** 2 - tangentialSq
      if (remainingSq <= 0) return -1
      return Math.sqrt(remainingSq) - normalComponent
    }
    const maximumTuningHeight = Math.min(
      getMaxHeightForDelta(startDelta),
      getMaxHeightForDelta(endDelta),
    )
    const minimumHalfPitch = Math.max(
      0.15,
      shorterStart.width + params.designRules.traceToTraceClearance,
    )
    const maximumToothCount = Math.floor(segmentLength / (minimumHalfPitch * 2))
    if (maximumTuningHeight <= 1e-9 || maximumToothCount < 1) return null
    return {
      routePointIndex,
      shorterStart,
      shorterEnd,
      longerStart,
      longerEnd,
      segmentLength,
      outwardDirection,
      maximumTuningHeight,
      maximumToothCount,
    }
  }

  const buildInsertions = (
    spec: NonNullable<ReturnType<typeof getSegmentTuningSpec>>,
    toothCount: number,
    tuningHeight: number,
  ) => {
    const shorterInsertions: PcbTraceWireRoutePoint[] = []
    const longerInsertions: PcbTraceWireRoutePoint[] = []
    for (
      let halfToothIndex = 1;
      halfToothIndex < toothCount * 2;
      halfToothIndex++
    ) {
      const progress = halfToothIndex / (toothCount * 2)
      const isToothPeak = halfToothIndex % 2 === 1
      shorterInsertions.push({
        route_type: "wire",
        x:
          spec.shorterStart.x +
          (spec.shorterEnd.x - spec.shorterStart.x) * progress +
          (isToothPeak ? spec.outwardDirection.x * tuningHeight : 0),
        y:
          spec.shorterStart.y +
          (spec.shorterEnd.y - spec.shorterStart.y) * progress +
          (isToothPeak ? spec.outwardDirection.y * tuningHeight : 0),
        width: spec.shorterStart.width,
        layer: spec.shorterStart.layer,
      })
      longerInsertions.push({
        route_type: "wire",
        x:
          spec.longerStart.x +
          (spec.longerEnd.x - spec.longerStart.x) * progress,
        y:
          spec.longerStart.y +
          (spec.longerEnd.y - spec.longerStart.y) * progress,
        width: spec.longerStart.width,
        layer: spec.longerStart.layer,
      })
    }
    return { shorterInsertions, longerInsertions }
  }

  const makeCandidate = (
    correctedShorterRoute: PcbTraceRoutePoint[],
    correctedLongerRoute: PcbTraceRoutePoint[],
  ): RoutedPairCandidate =>
    positiveIsShorter
      ? {
          ...candidate,
          positiveRoute: correctedShorterRoute,
          negativeRoute: correctedLongerRoute,
        }
      : {
          ...candidate,
          positiveRoute: correctedLongerRoute,
          negativeRoute: correctedShorterRoute,
        }

  const eligibleSpecs: Array<
    NonNullable<ReturnType<typeof getSegmentTuningSpec>>
  > = []
  for (
    let routePointIndex = 1;
    routePointIndex < shorterRoute.length - 2;
    routePointIndex++
  ) {
    const spec = getSegmentTuningSpec(routePointIndex)
    if (!spec) continue
    eligibleSpecs.push(spec)

    for (
      let toothCount = 1;
      toothCount <= spec.maximumToothCount;
      toothCount++
    ) {
      const halfPitch = spec.segmentLength / (toothCount * 2)
      const maxAddedForTeeth =
        toothCount * 2 * Math.hypot(halfPitch, spec.maximumTuningHeight) -
        spec.segmentLength
      if (maxAddedForTeeth + pair.maxLengthSkew + 1e-9 < requiredAddedLength) {
        continue
      }
      const targetAdded = Math.min(requiredAddedLength, maxAddedForTeeth)
      const tuningHeightSquared =
        ((spec.segmentLength + targetAdded) / (toothCount * 2)) ** 2 -
        halfPitch ** 2
      if (tuningHeightSquared <= 0) continue
      const tuningHeight = Math.min(
        spec.maximumTuningHeight,
        Math.sqrt(tuningHeightSquared),
      )
      const { shorterInsertions, longerInsertions } = buildInsertions(
        spec,
        toothCount,
        tuningHeight,
      )
      const correctedCandidate = makeCandidate(
        [
          ...shorterRoute.slice(0, routePointIndex + 1),
          ...shorterInsertions,
          ...shorterRoute.slice(routePointIndex + 1),
        ],
        [
          ...longerRoute.slice(0, routePointIndex + 1),
          ...longerInsertions,
          ...longerRoute.slice(routePointIndex + 1),
        ],
      )
      if (isCandidateValid(correctedCandidate)) return correctedCandidate
    }
  }

  // Fallback: distribute length compensation across multiple eligible segments
  // when no single segment has enough headroom on its own.
  if (eligibleSpecs.length > 1) {
    let remainingNeeded = requiredAddedLength
    const segmentPlans: Array<{
      routePointIndex: number
      shorterInsertions: PcbTraceWireRoutePoint[]
      longerInsertions: PcbTraceWireRoutePoint[]
    }> = []

    for (const spec of eligibleSpecs) {
      if (remainingNeeded <= pair.maxLengthSkew + 1e-9) break
      const halfPitch = spec.segmentLength / (spec.maximumToothCount * 2)
      const maxAdded =
        spec.maximumToothCount *
          2 *
          Math.hypot(halfPitch, spec.maximumTuningHeight) -
        spec.segmentLength
      if (maxAdded <= 1e-9) continue

      const targetAdded = Math.min(remainingNeeded, maxAdded)
      let chosenPlan: {
        toothCount: number
        tuningHeight: number
      } | null = null
      for (
        let toothCount = 1;
        toothCount <= spec.maximumToothCount;
        toothCount++
      ) {
        const toothHalfPitch = spec.segmentLength / (toothCount * 2)
        const tuningHeightSquared =
          ((spec.segmentLength + targetAdded) / (toothCount * 2)) ** 2 -
          toothHalfPitch ** 2
        if (tuningHeightSquared <= 0) continue
        const tuningHeight = Math.sqrt(tuningHeightSquared)
        if (tuningHeight <= spec.maximumTuningHeight + 1e-9) {
          chosenPlan = {
            toothCount,
            tuningHeight: Math.min(spec.maximumTuningHeight, tuningHeight),
          }
          break
        }
      }
      if (!chosenPlan) continue
      const { shorterInsertions, longerInsertions } = buildInsertions(
        spec,
        chosenPlan.toothCount,
        chosenPlan.tuningHeight,
      )
      segmentPlans.push({
        routePointIndex: spec.routePointIndex,
        shorterInsertions,
        longerInsertions,
      })
      remainingNeeded = Math.max(0, remainingNeeded - targetAdded)
    }

    if (
      segmentPlans.length > 1 &&
      remainingNeeded <= pair.maxLengthSkew + 1e-9
    ) {
      const combinedShorter = [...shorterRoute]
      const combinedLonger = [...longerRoute]
      for (let i = segmentPlans.length - 1; i >= 0; i--) {
        const plan = segmentPlans[i]!
        combinedShorter.splice(
          plan.routePointIndex + 1,
          0,
          ...plan.shorterInsertions,
        )
        combinedLonger.splice(
          plan.routePointIndex + 1,
          0,
          ...plan.longerInsertions,
        )
      }
      const combinedCandidate = makeCandidate(combinedShorter, combinedLonger)
      if (isCandidateValid(combinedCandidate)) return combinedCandidate
    }
  }

  return null
}
