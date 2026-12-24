# Schependomlaan door replay

Open [ifc.html](ifc.html) locally. Select a space pair and a simulated width. Replay checks the shortest sequence in order and stops at the first deficit. Inspect next door advances once and pauses playback. Reduced motion completes the checks immediately.

The saved extract is adapted from the [Schependomlaan dataset](https://github.com/openBIMstandards/Archive-DataSetSchependomlaan/tree/e6971d897b60f04ea28b4e3f2acf80d05f269197), design model by ROOT bv, © original owners. [Dataset terms](https://github.com/openBIMstandards/Archive-DataSetSchependomlaan/blob/e6971d897b60f04ea28b4e3f2acf80d05f269197/LICENSE.MD) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adaptation retains selected space codes, STEP door IDs and overall widths, adds English labels and converts shared boundary records into graph edges.

The reader expects the pinned export's field layout and millimetres. It retains doors with exactly two distinct adjoining spaces in the 3.xx group. The seven selected links form a tree. This is a schematic of design data, not a survey or a general IFC importer. Overall width can exceed usable opening width. No operational data, building access or live service is involved.

The optional refresh reads the pinned public file and verifies its SHA-256 before extraction. The UTC timestamp records retrieval only. The browser checks the serialized seven-door extract against a pinned SHA-256 digest both at startup and after parsing a download. If refresh fails, only a previously verified record remains active. Without one, comparison and replay stay disabled. Use a browser with Web Crypto on a local file or secure origin. This detects record drift, but cannot authenticate a modified application or confirm physical dimensions.

Run from this directory with `playwright-core` and Chrome installed.

```sh
node ifc-test.js
```

Set `PUBLIC_IFC=1` for the additional public download check. Default tests simulate connection failure locally.

## Width sensitivity

Switching mm, cm or m preserves a valid physical requirement. Use 0.1 mm increments. Invalid precision disables replay. The input unit never rescales the IFC export.

For a shortest sequence with minimum design width W, requirement R and independently bounded jamb positions ±e, the possible minimum margin spans W − R − 2e through W − R + 2e. Equality meets the requirement. The summary lists every door tied for the smallest margin and the first door whose lower margin is negative. Per-door ranges remain visible even when nominal replay stops earlier. The replay below it always uses nominal dimensions and stops at the first nominal failure.

From 3.06 to 3.01, 680 mm equals 68 cm or 0.68 m. With ±5 mm per side, the route margin ranges from −10 to +10 mm. At 670 mm all modeled widths meet the requirement. At 690 mm only the upper bound meets it. This deterministic scenario is not a survey, probability estimate or model of door hardware.

## One-door scenarios

Expand Compare destinations. Each scenario independently increases one nominal door width until its lower bound meets the requirement. The list ranks doors by newly qualifying destinations, then by the smaller increase. Routes with two or more insufficient doors are counted separately. With 850 mm and zero assumed error, increasing door #249851 by 170 mm adds one destination from 3.06 and seven from 3.01. These are comparisons within the extracted tree, with no assessment of construction feasibility or cost.

## Diagnosing refresh failures

The source line identifies the active record. A separate diagnostic identifies the failed stage and suggests a next check. An HTTP status comes from the response. A generic download failure can also reflect browser restrictions. A checksum mismatch means the downloaded or parsed content differs from the pinned reference. Failed refreshes do not restart the replay or replace a verified record. With no verified record, checks stay paused.

## Compare settings on one route

Use **Pin current settings** before changing the required width or assumed jamb error. The comparison shows the change in the lower end of the route margin in millimetres. **Restore pinned settings** restores the physical width in the currently selected unit and resets the error to its pinned value. Changing either endpoint or reloading clears the comparison.

## Which door should be measured first?

Compare destinations counts how many uncertain routes share each uncertain door. The panel shows the highest count, including ties. Routes already short throughout the modeled range at any door are excluded. Measuring a shared door may narrow uncertainty across several destinations without resolving every other door on those routes. Counts are not additive.

From 3.06 with 930 mm required and ±5 mm per jamb, six uncertain routes share #244066. The seventh route includes the 680 mm door and is excluded.

## BLE room transition review

Open Check BLE room transitions in the IFC replay. Select a time interval to load the estimated room pair into the existing door inspector. Five synthetic estimates cover 21 seconds. The width filter checks every modeled door between estimates. A room skipped by two consecutive estimates may reflect sparse sampling. A return to the original room within four seconds is a synthetic review rule. Neither signal establishes a positioning fault. No radio device, signal-strength data or actual movement history is used.

## Full IFC graph

The [extracted JSON](ifc-graph.json) covers all 100 IfcSpace records in the pinned export. STEP IDs distinguish duplicate room codes. Of 205 doors, 21 have boundaries for two distinct spaces. The remaining 184 stay in `unresolved` and create no links. Only 26 spaces touch a confirmed link. Missing relationships do not establish physical isolation. Widths are nominal IfcDoor OverallWidth values in mm.

Reproduce with the pinned file referenced by `source.url` in the JSON. The CLI verifies its checksum before parsing. This reader targets that export only.

```sh
node ifc-record.js model.ifc > reproduced.json
cmp reproduced.json ifc-graph.json
node ifc-test.js model.ifc
```

## Geometry candidates

Run `python3 ifc-infer.py model.ifc` and `node ifc-infer-test.js` in the project directory. The [augmented graph](ifc-augmented.json) keeps 21 boundary-confirmed doors in `edges`, adds 50 candidates in `inferred` and leaves 134 in `unresolved`. The [audit](ifc-evidence.json) records each door by STEP ID. The original graph and the replay do not use these estimates.

For this pinned export only, the script transforms 94 footprint polylines and six swept profiles into their parent placement frames. At each eligible door it probes both sides perpendicular to the local x axis. The audit lists offsets in mm. The two hit arrays use negative and positive normal offsets respectively. At each side both center samples at 150 and 250 mm and at least two lateral samples must agree on one space. Conflicting samples or inconsistent known boundaries exclude a candidate.

Against existing links the same probes reproduced 19 pairs and abstained on two. This is an internal consistency check using the same model, not independent validation. Probes do not verify wall openings, obstructions or usable passage. Unsupported frames, height offsets and missing widths can prevent inference.

## Storey verification

Run `python3 ifc-infer.py model.ifc --test && node ifc-infer-test.js`. A proposed pair requires a single common IfcBuildingStorey from door containment and space aggregation. All three parent frames must match that storey's placement. Door-to-room local elevation differences above 150 mm are rejected as a model-specific screening rule. The audit records these checks in door, first room, second room order. Unknown or conflicting assignments cannot create an inferred link. This check does not model vertical circulation.
