import { getLayerName } from "../../post-processing/geometry/getLayerName"
import { getTraceCopperGeometry } from "../../post-processing/model/getTraceCopperGeometry"
import type { SimplifiedPcbTraces } from "../../types"
import type { FixedCopperByLayer, FixedLayerCopper } from "../internal-types"

/**
 * Index immutable trace copper by z layer. Tuned routes are not part of this
 * index, so committing a meander never invalidates it.
 */
export const createFixedCopperByLayer = (
  traces: SimplifiedPcbTraces,
  layerCount: number,
): FixedCopperByLayer => {
  const traceCopper = traces.map((trace) =>
    getTraceCopperGeometry(trace, layerCount),
  )
  const segments = traceCopper.flatMap((copper) => copper.segments)
  const vias = traceCopper.flatMap((copper) => copper.vias)
  return Array.from({ length: layerCount }, (_, z): FixedLayerCopper => {
    const layer = getLayerName(z, layerCount)
    return {
      segments: segments.filter((segment) => segment.layer === layer),
      vias: vias.filter((via) => via.layers.includes(layer)),
    }
  })
}
