---
name: eco-containment-audit
description: Perform a hardware ECO blast-radius traversal, active collision check, Confluence FMEA invalidation audit, and Teamwork Graph sign-off ownership review before approving a manufacturing or firmware change.
---

# Hardware ECO & Containment Audit Protocol

When an engineer, quality lead, or automated workflow asks whether a hardware Engineering Change Order (ECO), field Non-Conformance Report (NCR), or embedded firmware change is safe to approve or merge, ALWAYS run this deterministic 4-step verification workflow:

1. **Identify the target**:
   - If given a Jira issue key (e.g., `PROJ-12`), invoke `analyze-eco-blast-radius`.
   - If given a physical part number, sub-assembly, or firmware file (e.g., `PN-3109`, `TCM-42`, `bms_thermal_ctrl.c`), invoke `check-component-pre-change`.
   - If asked for program-wide conflicts, invoke `detect-eco-collisions`.

2. **Cross-check sign-off ownership via Teamwork Graph**:
   - Invoke `find-subsystem-owners` when the user asks who must sign off or whether there is a single-point-of-failure / bus-factor bottleneck.

3. **Present an engineering release-gate brief** in this exact order:
   - **Release Gate Verdict & Containment Confidence Score** (`BLOCKED`, `AT_RISK`, or `READY_TO_SHIP`, plus `0-100` score).
   - **Multi-Hop Physical Blast Radius**: exact propagation paths from component/firmware up to affected vehicle/production lots.
   - **Active ECO / NCR Collisions**: list colliding Jira keys, shared sub-assemblies, and required sequencing.
   - **Invalidated Confluence Validation Protocols / FMEAs**: list each spec whose certified revision has drifted and must be re-tested.
   - **Teamwork Graph Sign-Off Owners & Bus-Factor Alert**.

4. **Generate the 8D Containment Dossier only when requested**:
   - If the user asks to create/publish the 8D report or document the containment plan, invoke `generate-8d-dossier` with the Jira `issueKey` and return the created Confluence page title & ID.

Never fabricate part numbers, test results, or Jira issue keys. Ground every claim strictly in the tool output.
