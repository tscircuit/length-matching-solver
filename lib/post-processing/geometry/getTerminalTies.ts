import type { SimplifiedPcbTrace } from "../../types"
import type { CopperSegment, ParsedTrace } from "../model/internal-types"

type TerminalTie = (segment: CopperSegment, other: CopperSegment) => boolean

/** Only a fanout at the shared port may touch the corresponding tie. */
export const getTerminalTies = (
  lanes: [ParsedTrace, ParsedTrace],
  immutableTraces: SimplifiedPcbTrace[],
): TerminalTie[] => {
  const ties: TerminalTie[] = []
  for (const trace of immutableTraces) {
    for (const side of ["start", "end"] as const) {
      const port = side === "start" ? trace.route[0] : trace.route.at(-1)
      if (port?.route_type !== "wire") continue
      const id =
        side === "start" ? port.start_pcb_port_id : port.end_pcb_port_id
      if (!id) continue
      for (const lane of lanes) {
        const terminal =
          id === lane.startPortId
            ? "start"
            : id === lane.endPortId
              ? "end"
              : null
        if (!terminal) continue
        const point =
          terminal === "start" ? lane.points[0]! : lane.points.at(-1)!
        if (
          point.x !== port.x ||
          point.y !== port.y ||
          point.layer !== port.layer
        )
          continue
        ties.push((segment, other) => {
          if (
            segment.connectionName !== lane.source.connection_name ||
            (segment.terminal !== terminal && segment.terminal !== "both") ||
            segment[terminal].x !== port.x ||
            segment[terminal].y !== port.y ||
            (other.terminal !== side && other.terminal !== "both") ||
            other[side] !== port
          )
            return false
          // Acute rays must separate by the sum of radii before the shorter
          // ray ends. Otherwise their copper overlaps for its entire length.
          const a = terminal === "start" ? segment.end : segment.start
          const b = side === "start" ? other.end : other.start
          const ax = a.x - port.x,
            ay = a.y - port.y
          const bx = b.x - port.x,
            by = b.y - port.y
          return (
            ax * bx + ay * by <= 0 ||
            Math.abs(ax * by - ay * bx) >
              ((segment.width + other.width) / 2) *
                Math.max(Math.hypot(ax, ay), Math.hypot(bx, by))
          )
        })
      }
    }
  }
  return ties
}
