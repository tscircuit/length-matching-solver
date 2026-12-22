import type {
  PcbTraceId,
  PcbViaForPostProcessing,
  SourceTraceId,
} from "../types"

/** Check whether an input PCB via already belongs to one of the traces in the target pair. */
export const isPairOwnedVia = ({
  pcbVia,
  pcbTraceIds,
  sourceTraceIds,
}: {
  pcbVia: PcbViaForPostProcessing
  pcbTraceIds: ReadonlySet<PcbTraceId>
  sourceTraceIds: ReadonlySet<SourceTraceId>
}): boolean =>
  Boolean(
    (pcbVia.pcb_trace_id && pcbTraceIds.has(pcbVia.pcb_trace_id)) ||
      (pcbVia.source_trace_id && sourceTraceIds.has(pcbVia.source_trace_id)),
  )
