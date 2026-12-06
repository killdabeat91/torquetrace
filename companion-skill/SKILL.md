---
name: torquetrace-prechange-guardrail
description: Open-source companion skill for third-party AI coding agents (Cursor, Claude Desktop, Codex, Antigravity) connected to TorqueTrace via Atlassian Rovo MCP (`torquetrace-mcp`). Checks physical BOM blast radius, active Jira ECO collisions, invalidated Confluence FMEAs, and Teamwork Graph sign-off owners before modifying embedded firmware or hardware parameters.
---

# TorqueTrace Pre-Change Hardware Guardrail (MCP Skill)

Use this skill whenever a developer edits embedded firmware, control loops, calibration tables, or CAD/BOM parameters (for example `bms_thermal_ctrl.c`, thermal loop pressure setpoints, coolant valve PWM ceilings, or sensor thresholds).

## Workflow

1. **Before proposing or applying code/parameter changes**, extract the referenced subsystem, part number, or firmware module name (such as `TCM-42`, `PN-3109`, `PN-8841`, `FW-BMS-42`, or `bms_thermal_ctrl.c`).
2. Call the TorqueTrace MCP tool **`check-component-pre-change`** with `partOrQuery`.
3. Inspect the returned `containment.verdict`:
   - If **`BLOCKED`**: STOP immediately. Warn the engineer about the active Jira NCR/ECO collision, affected vehicle lots, and invalidated Confluence validation specs. Do **not** recommend merging until de-conflicted.
   - If **`AT_RISK`**: List every invalidated Confluence test protocol (e.g., `TEST-16750`, `FMEA-042`) that must be re-qualified after the change.
4. If the engineer wants to know who must review the change, call **`find-subsystem-owners`** (powered by Atlassian Teamwork Graph) and surface any Bus-Factor = 1 bottlenecks.
5. If the engineer wants to log a formal containment record for a Jira ECO/NCR, call **`generate-8d-dossier`** with the Jira `issueKey`.
