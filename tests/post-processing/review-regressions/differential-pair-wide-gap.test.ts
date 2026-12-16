import { expect, test } from "bun:test"
import {
  PostProcessingSolver,
  type PostProcessingSolverParams,
} from "../../../lib"

test("routes a USB pair between two SOIC-8 chips", async () => {
  // Pipeline9's post-processing input for two chips and one <differentialpair>.
  const fixtureUrl = new URL(
    "../../../fixtures/differential-pair-wide-gap/differential-pair-wide-gap.json",
    import.meta.url,
  )
  const params: PostProcessingSolverParams = await Bun.file(fixtureUrl).json()
  const solver = new PostProcessingSolver(params)

  // BUG: the 45-degree step rejects a valid pair with a 1.25 mm gap.
  expect(() => solver.solve()).toThrow("produced invalid complete copper")

  await expect({
    ...solver.visualize(),
    texts: [
      { x: -9, y: 0, text: "U1", fontSize: 1 },
      { x: 9, y: 0, text: "U2", fontSize: 1 },
      {
        x: 0,
        y: 7,
        text: "BUG: expected 2 wires from U1 to U2, got 0",
        fontSize: 1,
        color: "#b91c1c",
      },
    ],
  }).toMatchGraphicsSvg(import.meta.path, { backgroundColor: "white" })
})
