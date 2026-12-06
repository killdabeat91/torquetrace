# TorqueTrace — Hardware ECO Blast-Radius, Collision & 8D Containment Graph

**Codegeist 2026** · **Category:** Apps for Specialized Industries *(Automotive, EV & Motorsport Manufacturing)*
**Runs on Atlassian** *(100% Native Forge Serverless · $0 External Hosting · $0 Forge LLM Cost)*

TorqueTrace fuses a multi-level physical **Bill of Materials (BOM)** with live **Jira ECO/NCR tickets**, **Confluence FMEA/Validation Spec pages**, and **Atlassian Teamwork Graph** ownership — surfacing hidden hardware change collisions, invalidated qualification tests, and single-point-of-failure sign-off bottlenecks before vehicles leave the bay.

---

## Core Capabilities

1. **Dual-Layer Context Graph (`Physical BOM × Atlassian Teamwork Graph`)**
   - Models multi-tier hardware lineage (`Component / Firmware Rev → Sub-Assembly → Vehicle System → Production Lot`) in `@forge/kvs`.
   - Calls the live **Atlassian Teamwork Graph GraphQL API** (`api.asUser().requestTeamworkGraph`) via 4 Curated Queries (`atlassianUserReportedJiraWorkItems`, `atlassianUserAssignedJiraWorkItems`, `jiraSpaceWorkItems`, `atlassianTeamsBySpace`) to resolve real cross-product contributors, connected Atlassian Teams, and **Bus-Factor = 1** bottlenecks.
2. **Deterministic Zero-Hallucination Engineering Engine (`src/engine/graphEngine.js`)**
   - **Multi-Hop BFS Blast-Radius Traversal**: Walks upstream from any changed/faulty part or firmware module to impacted sub-assemblies, systems, and vehicle production lots.
   - **Simultaneous ECO/NCR Collision Detector**: Pairwise hardware-envelope overlap analysis across all open Jira ECOs and field NCRs (e.g., catching a valve-seal material ECO colliding with a coolant-loop pressure ECO and an active NTC sensor trackside fault on `TCM-42`).
   - **Confluence FMEA & Test Spec Drift Auditor**: Compares certified hardware baseline revisions against current BOM revisions and live Confluence page versions to flag `INVALIDATED` validation protocols.
   - **1-Click 8D Containment & Traceability Dossier**: Generates a structured automotive 8D Confluence page (`D1–D8`) and posts a release-gate verdict comment + remote link back to Jira.
3. **Bi-Directional Jira & Confluence Interactive UI**
   - **Jira Global & Project Console (`jira:globalPage` + `jira:projectPage`)**: Interactive 4-tier SVG Blast-Radius Graph, What-If Fault Simulator, live BOM editor, and **1-Click "Seed EV Motorsport Program (Apex-E26)"** for instant zero-config evaluation.
   - **Jira Issue Panel (`jira:issuePanel`)**: Release-gate verdict, containment score, collision warnings, spec drift list, and 1-click 8D export directly on every ECO/NCR ticket.
   - **Confluence Live Page Banner (`confluence:pageBanner`)**: Automatically flags `INVALIDATED` / `REVIEW REQUIRED` specs at the top of Confluence FMEA/test pages with a 1-click **Mark Re-Qualified** loop.
4. **Unified Rovo Agent, Reusable Skill & Atlassian MCP (`1 Core Action Set → 3 AI Surfaces`)**
   - **`rovo:agent`**: *TorqueTrace Chief Engineer* — release-gate AI teammate in Rovo Chat.
   - **`rovo:skill`**: [`skills/eco-containment-audit/SKILL.md`](skills/eco-containment-audit/SKILL.md) — reusable 4-step engineering audit protocol for custom Studio agents.
   - **`rovo:mcp`**: *TorqueTrace Hardware MCP* — exposes all 5 deterministic engineering tools (`analyze-eco-blast-radius`, `detect-eco-collisions`, `check-component-pre-change`, `find-subsystem-owners`, `generate-8d-dossier`) to Rovo Studio and external MCP clients, paired with open-source [`companion-skill/SKILL.md`](companion-skill/SKILL.md) for IDE coding agents editing embedded firmware.

---

## Development & Verification

```bash
# 1. Run deterministic graph engine unit tests
node --test tests/graphEngine.test.mjs

# 2. Build 3-entry Custom UI bundle (Jira Panel, Global/Project Console, Confluence Banner)
cd static/main-custom-ui && npm install && npm run build && cd ..

# 3. Validate manifest & deploy to Forge
forge lint
forge deploy -e production

# 4. Install onto Jira and Confluence on the same Atlassian Cloud site
forge install --demo-site -p jira
forge install --demo-site -p confluence
```

## Open-Source Companion MCP Skill

Copy [`companion-skill/SKILL.md`](companion-skill/SKILL.md) into your IDE coding agent's skills directory (Cursor, Claude Desktop, Codex, Antigravity) connected to **TorqueTrace Hardware MCP** to enforce live pre-change hardware containment checks before modifying embedded firmware files such as `bms_thermal_ctrl.c`.
