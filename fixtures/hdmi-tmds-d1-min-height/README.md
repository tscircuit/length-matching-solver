# HDMI TMDS_D1 minimum-height tooth regression

This fixture reproduces `LengthMatchingNoSolutionError` for the TMDS_D1 bus on an HDMI input breakout with four TMDS pairs and a 0.5 mm maximum length skew.

Run from the repository root:

```sh
bun test tests/repros/hdmi-tmds-d1-min-height.test.ts --timeout 9999999
```

The observed-failure test confirms today's failure. The stacked fix flips it to the solved and length expectations. The failing comparison is `source_trace_4` against `source_trace_6`: the shorter line needs 0.5043 mm, which is 0.0043 mm beyond the 0.5 mm window. The exact-fit meander tooth is 0.408 mm, below the 0.45 mm minimum, so every candidate is rejected.

## Provenance

- Board: HDMI input breakout with four TMDS pairs and maxLengthSkew 0.5 mm.
- Captured from the board's autorouter phase at the bus length-matching stage, after the differential-pair stage.
- `input.json.gz` holds the solver input for the pair: four high-density routes, two original connections, no obstacles, no traces.
- Coordinates keep full precision because rounding them changes the fixed solver result.
- The fixture keeps all four hop routes. Removing any route either solves on main or changes the error.

Decompress for inspection:

```sh
gzip -dc fixtures/hdmi-tmds-d1-min-height/input.json.gz > hdmi-tmds-d1.json
```
