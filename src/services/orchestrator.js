/**
 * TorqueTrace Unified Orchestrator
 *
 * Single source of truth invoked by ALL 4 surfaces:
 *  - Jira Issue Panel (Custom UI)
 *  - Jira Project Page (Custom UI)
 *  - Rovo Agent + Reusable Rovo Skill Actions
 *  - Rovo MCP Server Tools (`rovo:mcp`)
 */
import { normalizeProjectKey } from '../domain/bomSchema.js';
import {
  addJiraComment,
  addJiraRemoteLink,
  createConfluencePage,
  getConfluencePage,
  getCurrentUser,
  getJiraIssue,
  getJiraProject,
  listConfluenceSpaces,
  searchProjectIssues,
} from './atlassianClient.js';
import {
  auditSpecInvalidation,
  build8dContainmentHtml,
  computeBlastRadius,
  computeContainmentScore,
  detectEcoCollisions,
} from '../engine/graphEngine.js';
import { resolveTeamworkGraphContext } from './teamworkGraphService.js';
import {
  getProjectBom,
  getProjectReports,
  listTrackedProjects,
  recordProjectReport,
  saveProjectBom,
} from './seederService.js';

function inferProjectKeyFromIssue(issueKey) {
  const m = String(issueKey || '').trim().toUpperCase().match(/^([A-Z][A-Z0-9_]+)-\d+$/);
  return m ? m[1] : null;
}

/**
 * Resolves the active BOM for a given projectKey (or finds the first tracked project when called from Rovo/MCP without a projectKey).
 */
async function resolveBomOrFallback(projectKey) {
  if (projectKey) {
    const bom = await getProjectBom(projectKey);
    if (bom) return { projectKey: normalizeProjectKey(projectKey), bom };
  }
  const tracked = await listTrackedProjects();
  for (const key of tracked) {
    const bom = await getProjectBom(key);
    if (bom) return { projectKey: key, bom };
  }
  return { projectKey: normalizeProjectKey(projectKey || ''), bom: null };
}

/**
 * Fetches live Confluence pages referenced by BOM specBindings (bounded & fault-tolerant).
 */
async function fetchLiveConfluenceMap(bom) {
  const map = new Map();
  const specsWithIds = (bom?.specBindings || []).filter((s) => s.pageId);
  await Promise.all(
    specsWithIds.map(async (s) => {
      const page = await getConfluencePage(s.pageId);
      if (page) {
        map.set(String(s.pageId), page);
      }
    })
  );
  return map;
}

/**
 * Full project-level context dashboard payload (used by Jira Project Page & Detect Collisions).
 */
export async function getProjectOverview({ projectKey, cloudId = null, simulatedNodeIds = null }) {
  const resolved = await resolveBomOrFallback(projectKey);
  const key = resolved.projectKey;
  const bom = resolved.bom;

  const currentUser = await getCurrentUser();
  let jiraProject = null;
  try {
    if (key) jiraProject = await getJiraProject(key);
  } catch {
    jiraProject = null;
  }

  if (!bom) {
    return {
      seeded: false,
      projectKey: key,
      projectName: jiraProject?.name || key,
      currentUser: currentUser ? { accountId: currentUser.accountId, displayName: currentUser.displayName } : null,
      message: 'No Hardware BOM Program configured for this project yet. Click "Seed EV Motorsport Program" to initialize.',
    };
  }

  const [liveIssues, liveConfluenceMap, reports] = await Promise.all([
    searchProjectIssues(key, 50),
    fetchLiveConfluenceMap(bom),
    getProjectReports(key),
  ]);

  const liveIssueMap = new Map(liveIssues.map((i) => [i.key, i]));

  // Choose active origin nodes: either simulated fault nodes OR leaf components/firmware currently under ECO/NCR
  const activeNodeIds =
    Array.isArray(simulatedNodeIds) && simulatedNodeIds.length > 0
      ? simulatedNodeIds
      : bom.nodes
          .filter(
            (n) =>
              ['fault_active', 'under_eco'].includes(n.status) &&
              ['component', 'firmware'].includes(n.category)
          )
          .map((n) => n.id);

  const simulationActive = Array.isArray(simulatedNodeIds) && simulatedNodeIds.length > 0;
  const blastRadius = computeBlastRadius(bom, activeNodeIds);
  const collisions = detectEcoCollisions(bom, liveIssueMap);
  const specAuditTargetIds = simulationActive
    ? blastRadius.impactedNodeIds
    : (bom.nodes || []).map((n) => n.id);
  const specAudits = auditSpecInvalidation(bom, specAuditTargetIds, liveConfluenceMap);

  const ownership = await resolveTeamworkGraphContext({
    cloudId,
    projectId: jiraProject?.id || null,
    currentUserAccountId: currentUser?.accountId || null,
    liveIssues,
    liveSpecs: bom.specBindings || [],
    impactedNodes: blastRadius.impactedNodes,
  });

  const containment = computeContainmentScore({
    blastRadius,
    collisions,
    specAudits,
    ownership,
  });

  // Enrich issue bindings with live Jira status/summary
  const issueBindings = (bom.issueBindings || []).map((b) => {
    const live = liveIssueMap.get(b.issueKey);
    return {
      ...b,
      summary: live?.fields?.summary || b.summary,
      status: live?.fields?.status?.name || b.status,
      assignee: live?.fields?.assignee?.displayName || 'Unassigned',
      updated: live?.fields?.updated || b.updatedAt,
    };
  });

  return {
    seeded: true,
    projectKey: key,
    projectName: jiraProject?.name || key,
    programName: bom.programName,
    industry: bom.industry,
    bom: {
      ...bom,
      issueBindings,
    },
    simulationActive: Array.isArray(simulatedNodeIds) && simulatedNodeIds.length > 0,
    blastRadius,
    collisions,
    specAudits,
    ownership,
    containment,
    reports,
    availableIssues: liveIssues.slice(0, 20).map((i) => ({
      key: i.key,
      summary: i.fields?.summary || i.key,
      status: i.fields?.status?.name || '',
    })),
  };
}

/**
 * Issue-level ECO / NCR Blast-Radius & Containment Analysis (used by Jira Issue Panel + Rovo/MCP).
 */
export async function analyzeIssueContext({ issueKey, projectKey = null, cloudId = null }) {
  const cleanIssueKey = String(issueKey || '').trim().toUpperCase();
  const targetProjectKey = normalizeProjectKey(projectKey || inferProjectKeyFromIssue(cleanIssueKey));
  const resolved = await resolveBomOrFallback(targetProjectKey);
  const key = resolved.projectKey || targetProjectKey;
  const bom = resolved.bom;

  let liveIssue = null;
  try {
    if (cleanIssueKey) {
      liveIssue = await getJiraIssue(cleanIssueKey);
    }
  } catch {
    liveIssue = null;
  }

  const issueSummary = liveIssue?.fields?.summary || cleanIssueKey;
  const issueStatus = liveIssue?.fields?.status?.name || 'Unknown';
  const currentUser = await getCurrentUser();
  const projectId = liveIssue?.fields?.project?.id || null;

  if (!bom) {
    return {
      seeded: false,
      bound: false,
      issueKey: cleanIssueKey,
      projectKey: key,
      issueSummary,
      issueStatus,
      message: 'TorqueTrace BOM has not been initialized for this project yet. Open TorqueTrace in the project sidebar and click "Seed EV Motorsport Program".',
    };
  }

  const binding = (bom.issueBindings || []).find(
    (b) => b.issueKey.toUpperCase() === cleanIssueKey
  );

  // Smart auto-detection: even if not explicitly bound yet, match part numbers mentioned in issue summary/labels
  let matchedNodeIds = binding?.nodeIds || [];
  let autoDetected = false;
  if (matchedNodeIds.length === 0 && liveIssue) {
    const haystack = `${issueSummary} ${(liveIssue.fields?.labels || []).join(' ')}`.toUpperCase();
    matchedNodeIds = bom.nodes
      .filter((n) => haystack.includes(n.partNumber.toUpperCase()) || haystack.includes(n.id.toUpperCase()))
      .map((n) => n.id);
    if (matchedNodeIds.length > 0) autoDetected = true;
  }

  const [liveIssues, liveConfluenceMap, reports] = await Promise.all([
    searchProjectIssues(key, 50),
    fetchLiveConfluenceMap(bom),
    getProjectReports(key),
  ]);
  const liveIssueMap = new Map(liveIssues.map((i) => [i.key, i]));

  if (matchedNodeIds.length === 0) {
    return {
      seeded: true,
      bound: false,
      issueKey: cleanIssueKey,
      projectKey: key,
      programName: bom.programName,
      issueSummary,
      issueStatus,
      bomNodes: bom.nodes.map((n) => ({
        id: n.id,
        partNumber: n.partNumber,
        name: n.name,
        category: n.category,
        revision: n.revision,
      })),
      message: `Issue ${cleanIssueKey} is not yet linked to a BOM component in ${bom.programName}. Select a component to run blast-radius & collision analysis.`,
    };
  }

  const blastRadius = computeBlastRadius(bom, matchedNodeIds);
  const bomForCollisions = binding
    ? bom
    : {
        ...bom,
        issueBindings: [
          {
            issueKey: cleanIssueKey,
            issueType: 'ECO',
            summary: issueSummary,
            status: issueStatus,
            nodeIds: matchedNodeIds,
          },
          ...(bom.issueBindings || []),
        ],
      };
  const collisions = detectEcoCollisions(bomForCollisions, liveIssueMap, cleanIssueKey);
  const specAudits = auditSpecInvalidation(bom, blastRadius.impactedNodeIds, liveConfluenceMap);

  const relevantIssues = liveIssues.filter((i) =>
    i.key === cleanIssueKey ||
    collisions.some((c) => c.issueA.issueKey === i.key || c.issueB.issueKey === i.key)
  );

  const ownership = await resolveTeamworkGraphContext({
    cloudId,
    projectId,
    currentUserAccountId: currentUser?.accountId || null,
    liveIssues: relevantIssues.length > 0 ? relevantIssues : liveIssues,
    liveSpecs: (bom.specBindings || []).filter((s) =>
      s.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid))
    ),
    impactedNodes: blastRadius.impactedNodes,
  });

  const containment = computeContainmentScore({
    blastRadius,
    collisions,
    specAudits,
    ownership,
  });

  const existingReport = reports.find((r) => r.issueKey === cleanIssueKey) || null;

  return {
    seeded: true,
    bound: Boolean(binding),
    autoDetected,
    issueKey: cleanIssueKey,
    projectKey: key,
    programName: bom.programName,
    issueSummary,
    issueStatus,
    issueType: binding?.issueType || 'ECO',
    linkedNodeIds: matchedNodeIds,
    bomNodes: bom.nodes.map((n) => ({
      id: n.id,
      partNumber: n.partNumber,
      name: n.name,
      category: n.category,
      revision: n.revision,
    })),
    blastRadius,
    collisions,
    specAudits,
    ownership,
    containment,
    existingReport,
  };
}

/**
 * Pre-Change Hardware Guardrail — THE KILLER MCP TOOL FOR IDE / FIRMWARE ENGINEERS.
 * Accepts a part number, firmware filename (e.g. "bms_thermal_ctrl.c"), or subsystem name
 * and checks active faults, ECO collisions, invalidated specs, and Teamwork Graph sign-off owners.
 */
export async function checkComponentPreChange({ partOrQuery, projectKey = null, cloudId = null }) {
  const resolved = await resolveBomOrFallback(projectKey);
  const bom = resolved.bom;
  const key = resolved.projectKey;

  if (!bom) {
    return {
      ok: false,
      verdict: 'NOT_INITIALIZED',
      message: 'No TorqueTrace BOM program found yet. Open a Jira project with TorqueTrace and seed or add a BOM first.',
    };
  }

  const rawQ = String(partOrQuery || '').trim().toLowerCase();
  const tokens = Array.from(
    new Set(
      rawQ
        .split(/[\s/,;|]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  );
  const matchesNode = (n, q) =>
    n.id.toLowerCase().includes(q) ||
    n.partNumber.toLowerCase().includes(q) ||
    n.name.toLowerCase().includes(q) ||
    (n.subsystem || '').toLowerCase().includes(q) ||
    (n.batchCode || '').toLowerCase().includes(q);

  let matchedNodes = bom.nodes.filter((n) => matchesNode(n, rawQ));
  if (matchedNodes.length === 0 && tokens.length > 0) {
    matchedNodes = bom.nodes.filter((n) => tokens.some((tok) => matchesNode(n, tok)));
  }

  if (matchedNodes.length === 0) {
    return {
      ok: true,
      projectKey: key,
      programName: bom.programName,
      query: partOrQuery,
      matchedNodes: [],
      verdict: 'NO_MATCH',
      availableParts: bom.nodes.map((n) => `${n.id} (${n.name}, ${n.revision})`),
      message: `No BOM component matched "${partOrQuery}". Try one of: ${bom.nodes.map((n) => n.id).join(', ')}.`,
    };
  }

  const seedIds = matchedNodes.map((n) => n.id);
  const [liveIssues, liveConfluenceMap] = await Promise.all([
    searchProjectIssues(key, 50),
    fetchLiveConfluenceMap(bom),
  ]);
  const liveIssueMap = new Map(liveIssues.map((i) => [i.key, i]));

  const blastRadius = computeBlastRadius(bom, seedIds);
  const allCollisions = detectEcoCollisions(bom, liveIssueMap);
  const relevantCollisions = allCollisions.filter((c) =>
    c.sharedNodes.some((sn) => blastRadius.impactedNodeIds.includes(sn.id)) ||
    c.issueA.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid)) ||
    c.issueB.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid))
  );

  const specAudits = auditSpecInvalidation(bom, blastRadius.impactedNodeIds, liveConfluenceMap);
  const currentUser = await getCurrentUser();
  let jiraProject = null;
  try {
    jiraProject = await getJiraProject(key);
  } catch {
    jiraProject = null;
  }

  const ownership = await resolveTeamworkGraphContext({
    cloudId,
    projectId: jiraProject?.id || null,
    currentUserAccountId: currentUser?.accountId || null,
    liveIssues,
    liveSpecs: (bom.specBindings || []).filter((s) =>
      s.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid))
    ),
    impactedNodes: blastRadius.impactedNodes,
  });

  const containment = computeContainmentScore({
    blastRadius,
    collisions: relevantCollisions,
    specAudits,
    ownership,
  });

  const relatedOpenTickets = (bom.issueBindings || [])
    .filter((b) => b.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid)))
    .map((b) => {
      const live = liveIssueMap.get(b.issueKey);
      return {
        issueKey: b.issueKey,
        issueType: b.issueType,
        summary: live?.fields?.summary || b.summary,
        status: live?.fields?.status?.name || b.status,
        nodeIds: b.nodeIds,
      };
    });

  return {
    ok: true,
    projectKey: key,
    programName: bom.programName,
    query: partOrQuery,
    matchedNodes: matchedNodes.map((n) => ({
      id: n.id,
      name: n.name,
      revision: n.revision,
      status: n.status,
      batchCode: n.batchCode,
    })),
    containment,
    blastRadius: {
      maxHop: blastRadius.maxHop,
      blastIndex: blastRadius.blastIndex,
      impactedNodes: blastRadius.impactedNodes.map((n) => ({
        id: n.id,
        name: n.name,
        category: n.category,
        status: n.status,
        hop: n.hop,
        path: n.propagationPath.join(' -> '),
      })),
      affectedLots: blastRadius.affectedLots.map((l) => `${l.id} (${l.batchCode})`),
    },
    relatedOpenTickets,
    collisions: relevantCollisions,
    invalidatedSpecs: specAudits.filter((s) => s.status !== 'CURRENT'),
    requiredSignOffOwners: ownership.owners.slice(0, 5),
    busFactorWarning: ownership.busFactorWarning,
    teamworkGraphStatus: ownership.telemetry.status,
  };
}

/**
 * Generates a live Confluence 8D Containment & Traceability Dossier page AND posts a summary comment + link on the Jira ECO/NCR.
 */
export async function generate8dContainmentDossier({ issueKey, projectKey = null, cloudId = null, siteBaseUrl = null }) {
  const analysis = await analyzeIssueContext({ issueKey, projectKey, cloudId });
  if (!analysis.seeded || (!analysis.bound && !analysis.autoDetected)) {
    return {
      ok: false,
      message: analysis.message || `Cannot generate 8D Dossier: issue ${issueKey} is not linked to a BOM node.`,
    };
  }

  const bom = await getProjectBom(analysis.projectKey);
  const storageHtml = build8dContainmentHtml({
    issueKey: analysis.issueKey,
    issueSummary: analysis.issueSummary,
    programName: analysis.programName,
    analysis,
    siteBaseUrl,
  });

  const timestampTag = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const pageTitle = `8D Containment Dossier — ${analysis.issueKey} (${timestampTag} UTC)`;

  let spaceId = bom?.confluenceSpaceId || null;
  if (!spaceId) {
    const spaces = await listConfluenceSpaces(10);
    spaceId = spaces.spaces?.[0]?.id ? String(spaces.spaces[0].id) : null;
  }

  let createdPage = null;
  let confluenceError = null;
  if (spaceId) {
    const res = await createConfluencePage({
      spaceId,
      title: pageTitle,
      storageHtml,
    });
    if (res.ok && res.page) {
      const rawBase = res.page._links?.base ? String(res.page._links.base).replace(/\/$/, '') : '';
      const rawWebUi = res.page._links?.webui ? String(res.page._links.webui) : '';
      const cleanSiteBase = siteBaseUrl ? String(siteBaseUrl).replace(/\/$/, '') : '';
      const resolvedUrl =
        rawBase && rawWebUi
          ? `${rawBase}${rawWebUi}`
          : cleanSiteBase && rawWebUi
            ? `${cleanSiteBase}/wiki${rawWebUi}`
            : rawWebUi
              ? `/wiki${rawWebUi}`
              : null;
      createdPage = {
        id: String(res.page.id),
        title: res.page.title,
        url: resolvedUrl,
      };
    } else {
      confluenceError = JSON.stringify(res.error);
    }
  } else {
    confluenceError = 'No accessible Confluence space found; posted 8D summary directly to Jira comments.';
  }

  const summaryLines = [
    `[TorqueTrace 8D Containment Report — ${analysis.containment.verdictLabel}]`,
    `Confidence Score: ${analysis.containment.score}/100 | Blast Radius: ${analysis.blastRadius.blastIndex}/100 (${analysis.blastRadius.maxHop} hops)`,
    `Affected Vehicle Lots: ${analysis.blastRadius.affectedLots.map((l) => `${l.id} (${l.batchCode})`).join(', ') || 'None'}`,
    `Active ECO/NCR Collisions: ${analysis.collisions.length > 0 ? analysis.collisions.map((c) => `${c.issueA.issueKey} <-> ${c.issueB.issueKey} [${c.severity}]`).join('; ') : 'None'}`,
    `Invalidated Confluence Specs: ${analysis.specAudits.filter((s) => s.status === 'INVALIDATED').map((s) => s.pageTitle).join('; ') || 'None'}`,
    `Teamwork Graph Sign-Off Owners: ${analysis.ownership.owners.map((o) => o.displayName).join(', ') || 'Unassigned'} (${analysis.ownership.busFactorWarning.message})`,
    createdPage
      ? `Confluence 8D Dossier created: "${createdPage.title}" (Page ID: ${createdPage.id})`
      : `Note: ${confluenceError}`,
  ];

  await addJiraComment(analysis.issueKey, summaryLines);

  const remoteUrl = createdPage?.url?.startsWith('http')
    ? createdPage.url
    : createdPage?.url && siteBaseUrl
      ? `${siteBaseUrl.replace(/\/$/, '')}${createdPage.url}`
      : null;

  if (createdPage && remoteUrl) {
    await addJiraRemoteLink(analysis.issueKey, {
      url: remoteUrl,
      title: createdPage.title,
      summary: `TorqueTrace 8D Containment Score: ${analysis.containment.score}/100`,
    });
  }

  const reportRecord = {
    id: `8D-${Date.now()}`,
    issueKey: analysis.issueKey,
    verdict: analysis.containment.verdict,
    score: analysis.containment.score,
    pageId: createdPage?.id || null,
    pageTitle: createdPage?.title || pageTitle,
    pageUrl: createdPage?.url || null,
    createdAt: new Date().toISOString(),
  };

  await recordProjectReport(analysis.projectKey, reportRecord);

  return {
    ok: true,
    report: reportRecord,
    confluencePage: createdPage,
    confluenceError,
    containment: analysis.containment,
    jiraCommentPosted: true,
  };
}

/**
 * Resolves live TorqueTrace hardware status for ANY Confluence page (used by confluence:pageBanner).
 * Matches either a tracked FMEA/Validation Spec page OR a generated 8D Containment Dossier page.
 */
export async function getConfluenceBannerContext(pageId) {
  const cleanPageId = String(pageId || '').trim();
  if (!cleanPageId) return { linked: false };

  const trackedProjects = await listTrackedProjects();
  for (const projectKey of trackedProjects) {
    const bom = await getProjectBom(projectKey);
    if (!bom) continue;

    // 1) Check if this page is a tracked Engineering Spec / FMEA
    const spec = (bom.specBindings || []).find((s) => String(s.pageId) === cleanPageId);
    if (spec) {
      const [livePage, liveIssues] = await Promise.all([
        getConfluencePage(cleanPageId),
        searchProjectIssues(projectKey, 50),
      ]);
      const livePageMap = new Map();
      if (livePage) livePageMap.set(cleanPageId, livePage);
      const liveIssueMap = new Map(liveIssues.map((i) => [i.key, i]));

      const blastRadius = computeBlastRadius(bom, spec.nodeIds || []);
      const audits = auditSpecInvalidation(bom, spec.nodeIds || [], livePageMap);
      const audit = audits.find((a) => a.id === spec.id) || audits[0] || null;
      const collisions = detectEcoCollisions(bom, liveIssueMap).filter((c) =>
        c.sharedNodes.some((sn) => blastRadius.impactedNodeIds.includes(sn.id)) ||
        c.issueA.nodeIds.some((nid) => (spec.nodeIds || []).includes(nid)) ||
        c.issueB.nodeIds.some((nid) => (spec.nodeIds || []).includes(nid))
      );

      const relatedTickets = (bom.issueBindings || [])
        .filter((b) => b.nodeIds.some((nid) => blastRadius.impactedNodeIds.includes(nid)))
        .map((b) => ({
          issueKey: b.issueKey,
          issueType: b.issueType,
          summary: liveIssueMap.get(b.issueKey)?.fields?.summary || b.summary,
        }));

      return {
        linked: true,
        kind: 'SPEC',
        projectKey,
        programName: bom.programName,
        specId: spec.id,
        specType: spec.specType,
        audit,
        affectedLots: blastRadius.affectedLots.map((l) => `${l.id} (${l.batchCode})`),
        collisionsCount: collisions.length,
        relatedTickets: relatedTickets.slice(0, 4),
      };
    }

    // 2) Check if this page is a generated 8D Containment Dossier
    const reports = await getProjectReports(projectKey);
    const report = reports.find((r) => String(r.pageId) === cleanPageId);
    if (report) {
      return {
        linked: true,
        kind: 'DOSSIER_8D',
        projectKey,
        programName: bom.programName,
        report,
      };
    }
  }

  // Not yet bound: return available tracked BOM programs so engineers can link this page in 1 click
  const availablePrograms = [];
  for (const projectKey of trackedProjects) {
    const bom = await getProjectBom(projectKey);
    if (!bom) continue;
    availablePrograms.push({
      projectKey,
      programName: bom.programName,
      nodes: (bom.nodes || []).map((n) => ({
        id: n.id,
        partNumber: n.partNumber,
        name: n.name,
        revision: n.revision,
        category: n.category,
      })),
    });
  }

  return { linked: false, pageId: cleanPageId, availablePrograms };
}

/**
 * Binds any Confluence page to one or more Hardware BOM nodes directly from the Confluence Page Banner.
 */
export async function bindConfluencePageToBom({
  projectKey,
  pageId,
  specType = 'FMEA',
  nodeIds = [],
}) {
  const cleanPageId = String(pageId || '').trim();
  const bom = await getProjectBom(projectKey);
  if (!bom || !cleanPageId) {
    return { ok: false, message: 'Missing valid BOM project or Confluence page ID.' };
  }

  const validNodeIds = Array.from(new Set(nodeIds)).filter((id) =>
    (bom.nodes || []).some((n) => n.id === id)
  );
  if (validNodeIds.length === 0) {
    return { ok: false, message: 'Select at least one BOM node to bind.' };
  }

  const [livePage, currentUser] = await Promise.all([
    getConfluencePage(cleanPageId),
    getCurrentUser(),
  ]);

  const nodesById = new Map((bom.nodes || []).map((n) => [n.id, n]));
  const certifiedRevisionMap = {};
  for (const nid of validNodeIds) {
    const node = nodesById.get(nid);
    if (node) certifiedRevisionMap[nid] = node.revision;
  }

  const existingIdx = (bom.specBindings || []).findIndex(
    (s) => String(s.pageId) === cleanPageId
  );

  const specRecord = {
    id: existingIdx >= 0 ? bom.specBindings[existingIdx].id : `SPEC-${cleanPageId}`,
    pageId: cleanPageId,
    pageTitle: livePage?.title || `Confluence Page ${cleanPageId}`,
    pageUrl: livePage?._links?.webui ? `/wiki${livePage._links.webui}` : null,
    spaceId: livePage?.spaceId ? String(livePage.spaceId) : bom.confluenceSpaceId || null,
    specType,
    nodeIds: validNodeIds,
    certifiedRevisionMap,
    lastVerifiedAt: new Date().toISOString(),
    lastKnownVersion: livePage?.version?.number || 1,
    authorAccountId: currentUser?.accountId || null,
    authorName: currentUser?.displayName || 'Engineering Author',
  };

  if (existingIdx >= 0) {
    bom.specBindings[existingIdx] = specRecord;
  } else {
    bom.specBindings = [specRecord, ...(bom.specBindings || [])];
  }

  await saveProjectBom(projectKey, bom);

  return {
    ok: true,
    banner: await getConfluenceBannerContext(cleanPageId),
  };
}

/**
 * Marks a Confluence Engineering Spec / FMEA as Re-Qualified against current BOM revisions.
 */
export async function requalifySpecToCurrentBom({ projectKey, specId }) {
  const bom = await getProjectBom(projectKey);
  if (!bom) {
    return { ok: false, message: `BOM for project ${projectKey} not found.` };
  }
  const spec = (bom.specBindings || []).find((s) => s.id === specId);
  if (!spec) {
    return { ok: false, message: `Spec ${specId} not found in BOM.` };
  }

  const nodesById = new Map((bom.nodes || []).map((n) => [n.id, n]));
  const updatedMap = { ...(spec.certifiedRevisionMap || {}) };
  for (const nid of spec.nodeIds || []) {
    const node = nodesById.get(nid);
    if (node) {
      updatedMap[nid] = node.revision;
    }
  }

  spec.certifiedRevisionMap = updatedMap;
  spec.lastVerifiedAt = new Date().toISOString();
  await saveProjectBom(projectKey, bom);

  return {
    ok: true,
    banner: await getConfluenceBannerContext(spec.pageId),
  };
}
