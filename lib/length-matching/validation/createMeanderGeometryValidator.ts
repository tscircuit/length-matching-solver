import type { RoutePoint } from "../../types"
import type { SegmentCandidate } from "../internal-types"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
} from "./createMeanderClearanceQuery"
import { isCandidateGeometryValid } from "./isCandidateGeometryValid"

type MeanderFit = ClearanceInput & { candidate: SegmentCandidate }
type MeanderGeometryValidator = (meanderPoints: RoutePoint[]) => boolean

/** Share one clearance query across all tooth and profile probes of this fit. */
export const createMeanderGeometryValidator = ({
  candidate,
  ...input
}: MeanderFit): MeanderGeometryValidator => {
  const getLayerGeometry = createMeanderClearanceQuery(input, candidate)
  return (meanderPoints: RoutePoint[]): boolean =>
    isCandidateGeometryValid({ ...input, meanderPoints }, getLayerGeometry)
}
