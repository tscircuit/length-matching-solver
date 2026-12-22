import type { RoutePoint } from "../../types"
import type { SegmentCandidate } from "../internal-types"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
} from "./createMeanderClearanceQuery"
import { isCandidateGeometryValid } from "./isCandidateGeometryValid"

/** Share one clearance query across all tooth and profile probes of this fit. */
export const createMeanderGeometryValidator = (
  input: ClearanceInput,
  candidate: SegmentCandidate,
): ((points: RoutePoint[]) => boolean) => {
  const getLayerGeometry = createMeanderClearanceQuery(input, candidate)
  return (meanderPoints: RoutePoint[]): boolean =>
    isCandidateGeometryValid({ ...input, meanderPoints }, getLayerGeometry)
}
