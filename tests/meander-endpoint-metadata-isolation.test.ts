import { expect, test } from "bun:test"
import { LengthMatchingSolver } from "../lib"

test("generated interior meander points do not inherit endpoint port or jumper metadata", (): void => {
  const solver = new LengthMatchingSolver({
    hdRoutes: [
      {
        connectionName: "P",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: [
          {
            x: 0,
            y: 0,
            z: 0,
            traceThickness: 0.15,
            pcb_port_id: "port_P_start",
            insideJumperPad: true,
          },
          {
            x: 10,
            y: 0,
            z: 0,
            traceThickness: 0.15,
            pcb_port_id: "port_P_end",
          },
        ],
      },
      {
        connectionName: "N",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: [
          { x: 0, y: -5, z: 0 },
          { x: 10, y: -5, z: 0 },
          { x: 10, y: -8, z: 0 },
        ],
      },
    ],
    originalConnections: [
      {
        name: "P",
        pointsToConnect: [
          { x: 0, y: 0, layer: "top", pcb_port_id: "port_P_start" },
          { x: 10, y: 0, layer: "top", pcb_port_id: "port_P_end" },
        ],
      },
      {
        name: "N",
        pointsToConnect: [
          { x: 0, y: -5, layer: "top" },
          { x: 10, y: -8, layer: "top" },
        ],
      },
    ],
    differentialPairs: [{ connectionNames: ["P", "N"], lengthTolerance: 0.05 }],
  })

  solver.solve()
  expect(solver.solved).toBe(true)

  const matchedPositive = solver.matchedHdRoutes[0]
  if (!matchedPositive) {
    throw new Error("Expected matched positive route")
  }
  expect(matchedPositive.route.length).toBeGreaterThan(2)
  expect(matchedPositive.route[0]?.pcb_port_id).toBe("port_P_start")
  expect(matchedPositive.route[0]?.insideJumperPad).toBe(true)
  expect(matchedPositive.route.at(-1)?.pcb_port_id).toBe("port_P_end")

  const interiorPoints = matchedPositive.route.slice(1, -1)
  expect(
    interiorPoints.every(
      (point) =>
        point.pcb_port_id === undefined &&
        point.insideJumperPad === undefined &&
        point.toNextSegmentType === undefined &&
        point.traceThickness === 0.15 &&
        point.z === 0,
    ),
  ).toBe(true)
})
