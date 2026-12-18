import type { SimplifiedPcbTrace } from "../../types"
import type { CopperSegment, ParsedTrace } from "../model/internal-types"

type TerminalTie = (segment: CopperSegment, other: CopperSegment) => boolean

/** Only a fanout at the shared port may touch the corresponding tie. */
export const getTerminalTies = (
  first: ParsedTrace,
  second: ParsedTrace,
  immutableTraces: SimplifiedPcbTrace[],
): TerminalTie[] => {
  const ties: TerminalTie[] = []
  for (const trace of immutableTraces) {
    const start = trace.route[0]
    const end = trace.route.at(-1)
    const ports = [
      start?.route_type === "wire" && start.start_pcb_port_id,
      end?.route_type === "wire" && end.end_pcb_port_id,
    ]
    for (const lane of [first, second]) {
      for (const [id, point] of [
        [lane.startPortId, lane.points[0]!],
        [lane.endPortId, lane.points.at(-1)!],
      ] as const) {
        if (!id || !ports.includes(id)) continue
        ties.push(
          (segment, other) =>
            segment.connectionName === lane.source.connection_name &&
            other.connectionName === trace.connection_name &&
            ((segment.start.x === point.x && segment.start.y === point.y) ||
              (segment.end.x === point.x && segment.end.y === point.y)),
        )
      }
    }
  }
  return ties
}
