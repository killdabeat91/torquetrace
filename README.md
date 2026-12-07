# TorqueTrace

**Codegeist 2026** · **Category:** Apps for Specialized Industries *(Automotive, EV & Motorsport Manufacturing)*
**Platform:** 100% Native Atlassian Forge Serverless (**Runs on Atlassian** eligible · $0 external hosting · $0 Forge LLM cost)

TorqueTrace connects a multi-tier physical **Bill of Materials (BOM)** with live **Jira ECO/NCR tickets**, **Confluence FMEA/validation specs**, **Atlassian Teamwork Graph** ownership, **Rovo Agents/Skills**, and **Atlassian MCP (`rovo:mcp`)** — catching overlapping hardware changes and out-of-date safety specs before parts or firmware ship.

---

## Features

- **4-Tier CAD BOM Schematic (`jira:globalPage` + `jira:projectPage`)**: Visualizes `Components & Firmware -> Sub-Assemblies -> Vehicle Systems -> Production Lots`, with live **Fault Simulation**, **Bump Revision** (`Rev-B -> Rev-C` with optional Jira ECO creation & audit trail), live node status control, and **1-Click EV Motorsport Program Seeder**.
- **PLM CSV / JSON BOM Import & Export**: Paste BOM tables exported from PLM tools; validated with 3-color **DFS cycle detection** so circular hardware dependencies are rejected cleanly.
- **Deterministic Graph & Containment Engine (`src/engine/graphEngine.js`)**: Multi-hop BFS blast-radius traversal, pairwise open ECO/NCR collision detection, Confluence revision-drift auditing, containment scoring (`0–100`), and Confluence Storage HTML 8D Dossier export. Covered by 8 automated unit tests (`npm test`).
- **Live Atlassian Teamwork Graph Integration (`src/services/teamworkGraphService.js`)**: Executes 4 live Curated Queries via `api.asUser().requestTeamworkGraph(...)` (`atlassianUserReportedJiraWorkItems`, `atlassianUserAssignedJiraWorkItems`, `jiraSpaceWorkItems`, `atlassianTeamsBySpace`) to resolve cross-product contributors and Bus-Factor bottlenecks.
- **Jira Issue Panel (`jira:issuePanel`) & Confluence Live Banner (`confluence:pageBanner`)**: Release-gate card and 1-click **Export 8D Dossier** inside Jira issues; live `SPEC INVALIDATED` / `REVIEW REQUIRED` banner, **Mark Re-Qualified**, and **Link to BOM** directly on Confluence pages.
- **Shared 5-Action Core for Rovo & MCP**:
  - `rovo:agent`: **TorqueTrace Chief Engineer**
  - `rovo:skill`: [`skills/eco-containment-audit/SKILL.md`](skills/eco-containment-audit/SKILL.md)
  - `rovo:mcp`: **TorqueTrace Hardware MCP** (`analyze-eco-blast-radius`, `detect-eco-collisions`, `check-component-pre-change`, `find-subsystem-owners`, `generate-8d-dossier`) + open-source [`companion-skill/SKILL.md`](companion-skill/SKILL.md) for IDE coding agents.

---

## Local Development & Verification

```bash
# Run all 8 deterministic graph engine & PLM parser unit tests
npm test

# Build 3-entry Custom UI bundle (Jira Console, Issue Panel, Confluence Banner)
npm run build:ui

# Validate manifest and deploy
npm run lint
npm run deploy:prod

# Install on Jira and Confluence
forge install --demo-site -p jira
forge install --demo-site -p confluence
```

## License

MIT — see [`LICENSE`](LICENSE).
