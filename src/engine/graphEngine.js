/**
 * TorqueTrace Deterministic Hardware Graph & Containment Engine
 *
 * Pure algorithmic backend (zero LLM dependency, zero hallucination):
 *  1. Multi-hop upward & lateral BFS Blast-Radius Traversal across Physical BOM
 *  2. Pairwise Active ECO / NCR Collision Detection across shared sub-assemblies
 *  3. Confluence FMEA / Validation Test Spec Staleness & Revision-Drift Audit
 *  4. Containment Readiness Score (0-100) with transparent penalty breakdown
 *  5. Automotive 8D Containment & Traceability Dossier HTML Generator (Confluence)
 */
import { CRITICALITY_WEIGHT } from '../domain/bomSchema.js';

function isClosedStatus(statusName) {
  const s = String(statusName || '').toLowerCase();
  return ['done', 'closed', 'resolved', 'released', 'cancelled', 'canceled'].some((k) =>
    s.includes(k)
  );
}

function buildAdjacency(edges = []) {
  const upstream = new Map(); // child -> [{ to, relation }]
  const downstream = new Map(); // parent -> [{ from, relation }]
  for (const edge of edges) {
    if (!upstream.has(edge.from)) upstream.set(edge.from, []);
    upstream.get(edge.from).push({ nodeId: edge.to, relation: edge.relation });

    if (!downstream.has(edge.to)) downstream.set(edge.to, []);
    downstream.get(edge.to).push({ nodeId: edge.from, relation: edge.relation });
  }
  return { upstream, downstream };
}

/**
 * Multi-hop BFS from seed nodeIds walking UP the BOM tree (component -> subassembly -> system -> lot)
 * and collecting exact shortest propagation paths and hop distances.
 */
export function computeBlastRadius(bom, seedNodeIds = []) {
  const nodesById = new Map((bom?.nodes || []).map((n) => [n.id, n]));
  const { upstream, downstream } = buildAdjacency(bom?.edges || []);

  const validSeeds = Array.from(new Set(seedNodeIds)).filter((id) => nodesById.has(id));
  const visited = new Map(); // nodeId -> { hop, path, direction }
  const queue = [];

  for (const id of validSeeds) {
    visited.set(id, { hop: 0, path: [id], direction: 'origin' });
    queue.push(id);
  }

  // Walk UPSTREAM (physical parent propagation: Part -> Sub-assembly -> System -> Vehicle Lot)
  while (queue.length > 0) {
    const currentId = queue.shift();
    const cur = visited.get(currentId);
    const parents = upstream.get(currentId) || [];
    for (const edge of parents) {
      if (!nodesById.has(edge.nodeId)) continue;
      if (!visited.has(edge.nodeId)) {
        visited.set(edge.nodeId, {
          hop: cur.hop + 1,
          path: [...cur.path, edge.nodeId],
          direction: 'upstream',
          relation: edge.relation,
        });
        queue.push(edge.nodeId);
      }
    }
  }

  // Also detect immediate DOWNSTREAM calibrated/controlled children of origin nodes
  for (const seedId of validSeeds) {
    const children = downstream.get(seedId) || [];
    for (const child of children) {
      if (!visited.has(child.nodeId) && nodesById.has(child.nodeId)) {
        visited.set(child.nodeId, {
          hop: 1,
          path: [seedId, child.nodeId],
          direction: 'downstream',
          relation: child.relation,
        });
      }
    }
  }

  const impactedNodes = [];
  const affectedLots = [];
  const impactedEdgeKeys = new Set();
  let maxHop = 0;
  let weightedSeverity = 0;

  for (const [nodeId, meta] of visited.entries()) {
    const node = nodesById.get(nodeId);
    if (!node) continue;
    maxHop = Math.max(maxHop, meta.hop);
    weightedSeverity += (CRITICALITY_WEIGHT[node.criticality] || 0.5) * (meta.hop === 0 ? 1.5 : 1.0);

    const enriched = {
      ...node,
      hop: meta.hop,
      direction: meta.direction,
      propagationPath: meta.path,
    };
    impactedNodes.push(enriched);

    if (node.category === 'lot') {
      affectedLots.push(enriched);
    }
  }

  // Highlight EVERY BOM edge connecting two impacted nodes along the propagation cascade
  for (const edge of bom?.edges || []) {
    if (visited.has(edge.from) && visited.has(edge.to)) {
      impactedEdgeKeys.add(`${edge.from}->${edge.to}`);
    }
  }

  impactedNodes.sort((a, b) => a.hop - b.hop || a.id.localeCompare(b.id));

  const totalNodes = Math.max(1, (bom?.nodes || []).length);
  const blastIndex = Math.min(100, Math.round((weightedSeverity / (totalNodes * 0.75)) * 100));

  return {
    originNodeIds: validSeeds,
    impactedNodeIds: impactedNodes.map((n) => n.id),
    impactedNodes,
    affectedLots,
    impactedEdgeKeys: Array.from(impactedEdgeKeys),
    maxHop,
    blastIndex,
  };
}

/**
 * Pairwise Active ECO / NCR Collision Detector.
 * Detects whenever two active Jira ECOs/NCRs share:
 *   - DIRECT_PART_COLLISION (same part/firmware node), OR
 *   - ENVELOPE_COLLISION (overlapping upstream sub-assembly / system envelope, e.g., PN-3109 + PN-8841 + TCM-42)
 */
export function detectEcoCollisions(bom, liveIssueMap = new Map(), focusIssueKey = null) {
  const bindings = (bom?.issueBindings || []).map((b) => {
    const live = liveIssueMap.get(b.issueKey);
    const liveStatus = live?.fields?.status?.name || b.status || 'In Progress';
    const liveSummary = live?.fields?.summary || b.summary || b.issueKey;
    return {
      ...b,
      status: liveStatus,
      summary: liveSummary,
      isOpen: !isClosedStatus(liveStatus),
      envelope: computeBlastRadius(bom, b.nodeIds || []),
    };
  });

  // Only active change orders (ECO) and active faults (NCR) can create change collisions;
  // downstream REQUAL verification gates are release checkpoints rather than conflicting changes.
  const openBindings = bindings.filter((b) => b.isOpen && b.issueType !== 'REQUAL');
  const collisions = [];

  for (let i = 0; i < openBindings.length; i++) {
    for (let j = i + 1; j < openBindings.length; j++) {
      const a = openBindings[i];
      const b = openBindings[j];

      if (focusIssueKey && a.issueKey !== focusIssueKey && b.issueKey !== focusIssueKey) {
        continue;
      }

      const directOverlap = (a.nodeIds || []).filter((id) => (b.nodeIds || []).includes(id));

      // Compute shared sub-assemblies & systems (excluding pure final vehicle lots unless direct)
      const nodesById = new Map((bom?.nodes || []).map((n) => [n.id, n]));
      const sharedEnvelopeIds = a.envelope.impactedNodeIds.filter((id) => {
        if (!b.envelope.impactedNodeIds.includes(id)) return false;
        const node = nodesById.get(id);
        return node && node.category !== 'lot';
      });

      if (directOverlap.length === 0 && sharedEnvelopeIds.length === 0) {
        continue;
      }

      const involvesFault = a.issueType === 'NCR' || b.issueType === 'NCR';
      const collisionType =
        directOverlap.length > 0
          ? 'DIRECT_PART_COLLISION'
          : involvesFault
            ? 'ACTIVE_FAULT_ENVELOPE_CONFLICT'
            : 'SHARED_SUBASSEMBLY_COLLISION';

      const severity =
        directOverlap.length > 0 || involvesFault
          ? 'CRITICAL'
          : sharedEnvelopeIds.some((id) => nodesById.get(id)?.criticality === 'critical')
            ? 'HIGH'
            : 'MODERATE';

      const catRank = { subassembly: 0, system: 1, component: 2, firmware: 2, lot: 3 };
      const sharedNodes = (directOverlap.length > 0 ? directOverlap : sharedEnvelopeIds)
        .map((id) => nodesById.get(id))
        .filter(Boolean)
        .sort((x, y) => (catRank[x.category] ?? 9) - (catRank[y.category] ?? 9))
        .map((n) => ({ id: n.id, name: n.name, category: n.category, revision: n.revision }));

      collisions.push({
        id: `${a.issueKey}__${b.issueKey}`,
        collisionType,
        severity,
        issueA: {
          issueKey: a.issueKey,
          issueType: a.issueType,
          summary: a.summary,
          status: a.status,
          nodeIds: a.nodeIds,
        },
        issueB: {
          issueKey: b.issueKey,
          issueType: b.issueType,
          summary: b.summary,
          status: b.status,
          nodeIds: b.nodeIds,
        },
        sharedNodes,
        recommendation:
          collisionType === 'ACTIVE_FAULT_ENVELOPE_CONFLICT'
            ? `Hold ECO approval until active trackside fault (${a.issueType === 'NCR' ? a.issueKey : b.issueKey}) root cause is contained inside ${sharedNodes[0]?.id || 'shared assembly'}.`
            : `Sequence and co-validate ${a.issueKey} and ${b.issueKey} together on ${sharedNodes[0]?.id || 'shared assembly'} before re-running qualification tests.`,
      });
    }
  }

  const severityRank = { CRITICAL: 0, HIGH: 1, MODERATE: 2 };
  collisions.sort((x, y) => (severityRank[x.severity] ?? 9) - (severityRank[y.severity] ?? 9));
  return collisions;
}

/**
 * Audits all Confluence Validation Specs / FMEAs linked to any node in the blast radius.
 * Flags INVALIDATED when certified component revision differs from current BOM revision
 * OR when an active ECO/NCR node update occurred after the Confluence page was last verified.
 */
export function auditSpecInvalidation(bom, impactedNodeIds = [], liveConfluencePageMap = new Map()) {
  const impactedSet = new Set(impactedNodeIds);
  const nodesById = new Map((bom?.nodes || []).map((n) => [n.id, n]));
  const results = [];

  for (const spec of bom?.specBindings || []) {
    const matchedNodeIds = (spec.nodeIds || []).filter((id) => impactedSet.has(id));
    if (matchedNodeIds.length === 0) continue;

    const livePage = spec.pageId ? liveConfluencePageMap.get(String(spec.pageId)) : null;
    const liveVersionNumber = livePage?.version?.number ?? spec.lastKnownVersion ?? 1;
    const liveLastUpdated = livePage?.version?.createdAt || spec.lastVerifiedAt || null;
    const liveTitle = livePage?.title || spec.pageTitle;

    const revisionDrifts = [];
    let hasActiveFaultOrEco = false;

    for (const nodeId of matchedNodeIds) {
      const node = nodesById.get(nodeId);
      if (!node) continue;
      const certifiedRev = spec.certifiedRevisionMap?.[nodeId];
      if (certifiedRev && certifiedRev !== node.revision) {
        revisionDrifts.push({
          nodeId,
          nodeName: node.name,
          certifiedRevision: certifiedRev,
          currentRevision: node.revision,
        });
      }
      if (['fault_active', 'under_eco', 'containment_hold'].includes(node.status)) {
        hasActiveFaultOrEco = true;
      }
    }

    let status = 'CURRENT';
    let reason = 'Certified against current BOM revisions.';

    if (revisionDrifts.length > 0) {
      status = 'INVALIDATED';
      const first = revisionDrifts[0];
      reason = `Certified for ${first.nodeId} ${first.certifiedRevision}, but BOM is now at ${first.currentRevision}. Physical re-qualification required.`;
    } else if (hasActiveFaultOrEco) {
      status = 'REVIEW_REQUIRED';
      reason = `Linked hardware (${matchedNodeIds.join(', ')}) has an active ECO/NCR or containment hold.`;
    }

    const liveBase = livePage?._links?.base ? String(livePage._links.base).replace(/\/$/, '') : '';
    const liveWebUi = livePage?._links?.webui ? String(livePage._links.webui) : '';
    const resolvedFullUrl = liveBase && liveWebUi ? `${liveBase}${liveWebUi}` : spec.pageUrl;

    results.push({
      id: spec.id,
      pageId: spec.pageId,
      pageTitle: liveTitle,
      pageUrl: resolvedFullUrl,
      specType: spec.specType,
      status,
      reason,
      matchedNodeIds,
      revisionDrifts,
      confluenceVersion: liveVersionNumber,
      lastVerifiedAt: liveLastUpdated,
      authorName: spec.authorName || 'Engineering QA',
      isLiveConfluencePage: Boolean(livePage),
    });
  }

  const order = { INVALIDATED: 0, REVIEW_REQUIRED: 1, CURRENT: 2 };
  results.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  return results;
}

/**
 * Deterministic 0-100 Containment & Ship Confidence Score.
 */
export function computeContainmentScore({ blastRadius, collisions = [], specAudits = [], ownership = null }) {
  let score = 100;
  const breakdown = [];

  const criticalCollisions = collisions.filter((c) => c.severity === 'CRITICAL').length;
  const otherCollisions = collisions.length - criticalCollisions;
  if (criticalCollisions > 0) {
    const penalty = Math.min(36, criticalCollisions * 18);
    score -= penalty;
    breakdown.push({ label: `${criticalCollisions} critical ECO/NCR collision(s)`, penalty: -penalty });
  }
  if (otherCollisions > 0) {
    const penalty = Math.min(18, otherCollisions * 10);
    score -= penalty;
    breakdown.push({ label: `${otherCollisions} shared-assembly collision(s)`, penalty: -penalty });
  }

  const invalidatedSpecs = specAudits.filter((s) => s.status === 'INVALIDATED').length;
  const reviewSpecs = specAudits.filter((s) => s.status === 'REVIEW_REQUIRED').length;
  if (invalidatedSpecs > 0) {
    const penalty = Math.min(26, invalidatedSpecs * 13);
    score -= penalty;
    breakdown.push({ label: `${invalidatedSpecs} invalidated Confluence spec(s)`, penalty: -penalty });
  }
  if (reviewSpecs > 0) {
    const penalty = Math.min(10, reviewSpecs * 5);
    score -= penalty;
    breakdown.push({ label: `${reviewSpecs} spec(s) pending review`, penalty: -penalty });
  }

  const activeFaultNodes = (blastRadius?.impactedNodes || []).filter((n) => n.status === 'fault_active').length;
  if (activeFaultNodes > 0) {
    const penalty = Math.min(16, activeFaultNodes * 12);
    score -= penalty;
    breakdown.push({ label: `${activeFaultNodes} active field fault node(s) in blast radius`, penalty: -penalty });
  }

  if (ownership?.busFactorWarning?.level && ownership.busFactorWarning.level !== 'HEALTHY') {
    const penalty = 8;
    score -= penalty;
    breakdown.push({ label: `Teamwork Graph bus-factor bottleneck (${ownership.busFactorWarning.busFactor})`, penalty: -penalty });
  }

  score = Math.max(0, Math.min(100, score));

  let verdict = 'READY_TO_SHIP';
  let verdictLabel = 'Ready for Release Gate';
  if (score < 45 || criticalCollisions > 0) {
    verdict = 'BLOCKED';
    verdictLabel = 'BLOCKED — Containment Hold Required';
  } else if (score < 78 || invalidatedSpecs > 0) {
    verdict = 'AT_RISK';
    verdictLabel = 'AT RISK — Re-Qualification Required';
  }

  return {
    score,
    verdict,
    verdictLabel,
    breakdown,
  };
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an Automotive 8D Containment & Traceability Dossier in Confluence Storage HTML.
 */
export function build8dContainmentHtml({ issueKey, issueSummary, programName, analysis, siteBaseUrl }) {
  const now = new Date().toISOString();
  const { containment, blastRadius, collisions, specAudits, ownership } = analysis;
  const statusColor =
    containment.verdict === 'BLOCKED' ? 'Red' : containment.verdict === 'AT_RISK' ? 'Yellow' : 'Green';

  const lotRows =
    (blastRadius.affectedLots || []).length > 0
      ? blastRadius.affectedLots
          .map(
            (lot) =>
              `<tr><td><strong>${escapeXml(lot.partNumber)}</strong></td><td>${escapeXml(lot.name)}</td><td>${escapeXml(lot.batchCode)}</td><td>${escapeXml(lot.status.toUpperCase())}</td><td>${escapeXml(lot.propagationPath.join(' → '))}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="5">No downstream vehicle lots affected.</td></tr>';

  const collisionRows =
    collisions.length > 0
      ? collisions
          .map(
            (c) =>
              `<tr><td><strong>${escapeXml(c.severity)}</strong></td><td>${escapeXml(c.issueA.issueKey)} ↔ ${escapeXml(c.issueB.issueKey)}</td><td>${escapeXml(c.sharedNodes.map((n) => n.id).join(', '))}</td><td>${escapeXml(c.recommendation)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="4">No active ECO/NCR envelope collisions detected.</td></tr>';

  const specRows =
    specAudits.length > 0
      ? specAudits
          .map(
            (s) =>
              `<tr><td><strong>${escapeXml(s.status)}</strong></td><td>${escapeXml(s.specType)}</td><td>${escapeXml(s.pageTitle)}</td><td>${escapeXml(s.reason)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="4">No linked Confluence validation specs impacted.</td></tr>';

  const ownerRows =
    (ownership?.owners || []).length > 0
      ? ownership.owners
          .map(
            (o) =>
              `<tr><td>${escapeXml(o.displayName)}</td><td>${escapeXml(o.roles.join(', '))}</td><td>${o.contextScore}</td><td>${o.twgVerified ? 'Verified via Teamwork Graph' : 'Jira / Confluence Authorship'}</td><td>☐ Pending Sign-Off</td></tr>`
          )
          .join('')
      : '<tr><td colspan="5">Assign subsystem owners in Jira & Confluence before sign-off.</td></tr>';

  const jiraLink = siteBaseUrl
    ? `<a href="${escapeXml(siteBaseUrl)}/browse/${escapeXml(issueKey)}">${escapeXml(issueKey)}</a>`
    : escapeXml(issueKey);

  return `
<ac:structured-macro ac:name="info">
  <ac:rich-text-body>
    <p><strong>TorqueTrace 8D Containment &amp; Traceability Dossier</strong> · Program: ${escapeXml(programName)} · Generated: ${escapeXml(now)}</p>
    <p>Source Ticket: ${jiraLink} — ${escapeXml(issueSummary)} · Release Gate:
      <ac:structured-macro ac:name="status">
        <ac:parameter ac:name="title">${escapeXml(containment.verdictLabel)}</ac:parameter>
        <ac:parameter ac:name="colour">${statusColor}</ac:parameter>
      </ac:structured-macro>
      (Confidence Score: <strong>${containment.score}/100</strong>)
    </p>
  </ac:rich-text-body>
</ac:structured-macro>

<h2>D1 — Cross-Functional Sign-Off Team (Teamwork Graph Context)</h2>
<p><strong>Bus-Factor Assessment:</strong> ${escapeXml(ownership?.busFactorWarning?.message || 'Evaluated')} · <em>Teamwork Graph API Status: ${escapeXml(ownership?.telemetry?.status || 'live')}</em></p>
<table>
  <thead><tr><th>Engineer / Owner</th><th>Detected Roles</th><th>Context Weight</th><th>Graph Source</th><th>Release Gate Sign-Off</th></tr></thead>
  <tbody>${ownerRows}</tbody>
</table>

<h2>D2 &amp; D3 — Interim Containment &amp; Affected Vehicle Lots</h2>
<p>Origin BOM Nodes: <strong>${escapeXml(blastRadius.originNodeIds.join(', ') || 'None')}</strong> · Max Propagation Hops: <strong>${blastRadius.maxHop}</strong> · Blast Radius Index: <strong>${blastRadius.blastIndex}/100</strong></p>
<table>
  <thead><tr><th>Lot ID</th><th>Fleet / Program Lot</th><th>VIN / Batch Range</th><th>Current Status</th><th>Multi-Hop Propagation Path</th></tr></thead>
  <tbody>${lotRows}</tbody>
</table>

<h2>D4 — Active ECO &amp; Field Fault Collisions</h2>
<table>
  <thead><tr><th>Severity</th><th>Colliding Tickets</th><th>Shared Hardware Envelope</th><th>Required De-Confliction Action</th></tr></thead>
  <tbody>${collisionRows}</tbody>
</table>

<h2>D5 &amp; D6 — Invalidated Validation Protocols &amp; Re-Qualification Plan</h2>
<table>
  <thead><tr><th>Audit Status</th><th>Spec Type</th><th>Confluence Document</th><th>Drift / Required Action</th></tr></thead>
  <tbody>${specRows}</tbody>
</table>

<h2>D7 &amp; D8 — Preventive Guardrails &amp; Release Closure</h2>
<ul>
  <li>Enforce pre-change MCP check (<code>torquetrace-mcp</code>) in embedded firmware &amp; CAD workflows before merging parameter updates on impacted sub-assemblies.</li>
  <li>All <strong>INVALIDATED</strong> test protocols above must be re-executed and updated in Confluence before transitioning ${escapeXml(issueKey)} to Released.</li>
</ul>
`.trim();
}

/**
 * Deterministically increments an automotive/engineering revision string:
 *  - "Rev-B"       -> "Rev-C"
 *  - "Rev-Z"       -> "Rev-AA"
 *  - "v4.2.1"      -> "v4.2.2"
 *  - "Build-26.07" -> "Build-26.08"
 */
export function incrementRevision(rev) {
  const s = String(rev || 'Rev-A').trim();
  const revLetter = s.match(/^(Rev[-_\s]?)([A-Z]+)$/i);
  if (revLetter) {
    const prefix = revLetter[1];
    const letters = revLetter[2].toUpperCase();
    // Base-26 increment (A..Z, Z -> AA)
    const chars = letters.split('');
    let carry = 1;
    for (let i = chars.length - 1; i >= 0 && carry; i--) {
      const code = chars[i].charCodeAt(0) - 65 + carry;
      if (code >= 26) {
        chars[i] = 'A';
        carry = 1;
      } else {
        chars[i] = String.fromCharCode(65 + code);
        carry = 0;
      }
    }
    if (carry) chars.unshift('A');
    return `${prefix}${chars.join('')}`;
  }

  const trailingNum = s.match(/^(.*?)(\d+)$/);
  if (trailingNum) {
    const prefix = trailingNum[1];
    const numStr = trailingNum[2];
    const nextNum = String(Number(numStr) + 1).padStart(numStr.length, '0');
    return `${prefix}${nextNum}`;
  }

  return `${s}.1`;
}

/**
 * 3-color DFS Directed Acyclic Graph (DAG) validator.
 * Prevents physical BOM cycles (e.g., Part A inside Assembly B inside Part A) during CSV/JSON imports.
 */
export function validateBomDag(nodes = [], edges = []) {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const adj = new Map();
  for (const id of nodeIds) adj.set(id, []);
  for (const e of edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) continue;
    if (e.from === e.to) {
      return { valid: false, cyclePath: [e.from, e.to], message: `Self-loop detected on ${e.from}` };
    }
    adj.get(e.from).push(e.to);
  }

  const state = new Map(); // 0=unvisited, 1=visiting, 2=visited
  const stack = [];

  function dfs(u) {
    state.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) || []) {
      const st = state.get(v) || 0;
      if (st === 1) {
        const idx = stack.indexOf(v);
        return [...stack.slice(idx), v];
      }
      if (st === 0) {
        const cycle = dfs(v);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(u, 2);
    return null;
  }

  for (const id of nodeIds) {
    if ((state.get(id) || 0) === 0) {
      const cycle = dfs(id);
      if (cycle) {
        return {
          valid: false,
          cyclePath: cycle,
          message: `Circular physical BOM dependency detected: ${cycle.join(' -> ')}`,
        };
      }
    }
  }
  return { valid: true, cyclePath: null, message: 'Valid acyclic BOM DAG.' };
}

/**
 * Parses a PLM-exported CSV BOM table into nodes + parent edges.
 * Expected columns: partNumber,name,revision,category,criticality,parentPartNumber,supplier,batchCode
 */
export function parseBomCsv(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  if (lines.length === 0) {
    throw new Error('CSV input is empty.');
  }

  const splitCsvRow = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCols = splitCsvRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols[0].includes('part') || firstCols[0] === 'id';
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const validCategories = new Set(['component', 'firmware', 'subassembly', 'system', 'lot']);
  const validCriticality = new Set(['critical', 'high', 'medium', 'low']);

  const now = new Date().toISOString();
  const nodes = [];
  const edges = [];

  for (const row of dataLines) {
    const cols = splitCsvRow(row);
    const rawId = (cols[0] || '').toUpperCase().replace(/\s+/g, '-');
    const name = cols[1] || '';
    if (!rawId || !name) continue;

    const revision = cols[2] || 'Rev-A';
    const rawCat = (cols[3] || 'component').toLowerCase();
    const category = validCategories.has(rawCat) ? rawCat : 'component';
    const rawCrit = (cols[4] || 'high').toLowerCase();
    const criticality = validCriticality.has(rawCrit) ? rawCrit : 'high';
    const parentId = (cols[5] || '').toUpperCase().replace(/\s+/g, '-');
    const supplier = cols[6] || 'External PLM Import';
    const batchCode = cols[7] || `LOT-${rawId}`;

    nodes.push({
      id: rawId,
      partNumber: rawId,
      name,
      revision,
      previousRevision: revision,
      category,
      status: 'nominal',
      criticality,
      supplier,
      batchCode,
      subsystem: 'PLM Imported',
      subsystemOwnerHint: 'Subsystem Lead',
      updatedAt: now,
    });

    if (parentId) {
      edges.push({ from: rawId, to: parentId, relation: 'installed_in' });
    }
  }

  if (nodes.length === 0) {
    throw new Error('No valid BOM rows found. Use: partNumber,name,revision,category,criticality,parentPartNumber,supplier,batchCode');
  }

  return { nodes, edges };
}

/**
 * Exports a BOM graph to PLM-friendly CSV format.
 */
export function exportBomCsv(bom) {
  const parentMap = new Map();
  for (const e of bom?.edges || []) {
    if (!parentMap.has(e.from)) parentMap.set(e.from, e.to);
  }
  const esc = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = 'partNumber,name,revision,category,criticality,parentPartNumber,supplier,batchCode';
  const rows = (bom?.nodes || []).map((n) =>
    [
      n.partNumber,
      n.name,
      n.revision,
      n.category,
      n.criticality,
      parentMap.get(n.id) || '',
      n.supplier || '',
      n.batchCode || '',
    ]
      .map(esc)
      .join(',')
  );
  return [header, ...rows].join('\n');
}
