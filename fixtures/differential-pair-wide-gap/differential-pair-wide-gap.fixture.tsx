import { GenericSolverDebugger } from "@tscircuit/solver-utils/react"
import {
  PostProcessingSolver,
  type PostProcessingSolverParams,
} from "../../lib"
import reproInput from "./differential-pair-wide-gap.json"

export default function DifferentialPairWideGapFixture(): React.JSX.Element {
  const createSolver = (): PostProcessingSolver => {
    // SAFETY: This captured solver input is also validated by the matching regression test.
    const params = reproInput as unknown as PostProcessingSolverParams
    return new PostProcessingSolver(params)
  }

  return <GenericSolverDebugger createSolver={createSolver} />
}
