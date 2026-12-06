/**
 * TorqueTrace Shared Forge Actions
 *
 * The exact same 5 deterministic backend actions power:
 *   1. rovo:agent ("TorqueTrace Chief Engineer")
 *   2. rovo:skill ("eco-containment-audit" — reusable by other Rovo Studio agents)
 *   3. rovo:mcp   ("TorqueTrace MCP" — callable by external IDE / AI coding agents)
 */
import {
  analyzeIssueContext,
  checkComponentPreChange,
  generate8dContainmentDossier,
  getProjectOverview,
} from './services/orchestrator.js';

function extractCloudId(context) {
  return context?.cloudId || context?.installContext?.split('/').pop() || null;
}

/**
 * Action 1: Analyze multi-hop BOM blast radius, invalidated specs, and containment score for a Jira ECO/NCR.
 */
export async function analyzeEcoBlastRadius(payload, context) {
  console.log(`[TorqueTrace Action] analyze-eco-blast-radius payload=${JSON.stringify(payload || {})}`);
  const issueKey = payload?.issueKey;
  const projectKey = payload?.projectKey || null;
  if (!issueKey) {
    return { ok: false, error: 'Missing required parameter: issueKey (e.g., PROJ-12).' };
  }
  const result = await analyzeIssueContext({
    issueKey,
    projectKey,
    cloudId: extractCloudId(context),
  });

  if (!result.seeded || (!result.bound && !result.autoDetected)) {
    return result;
  }

  return {
    ok: true,
    issueKey: result.issueKey,
    issueSummary: result.issueSummary,
    programName: result.programName,
    containment: result.containment,
    linkedBomNodes: result.linkedNodeIds,
    blastRadius: {
      maxHop: result.blastRadius.maxHop,
      blastIndex: result.blastRadius.blastIndex,
      impactedNodes: result.blastRadius.impactedNodes.map((n) => ({
        id: n.id,
        name: n.name,
        category: n.category,
        revision: n.revision,
        status: n.status,
        hop: n.hop,
        path: n.propagationPath.join(' -> '),
      })),
      affectedLots: result.blastRadius.affectedLots.map((l) => ({
        id: l.id,
        name: l.name,
        batchCode: l.batchCode,
        status: l.status,
      })),
    },
    collisions: result.collisions.map((c) => ({
      severity: c.severity,
      collisionType: c.collisionType,
      pair: `${c.issueA.issueKey} <-> ${c.issueB.issueKey}`,
      sharedHardware: c.sharedNodes.map((n) => `${n.id} (${n.name})`),
      recommendation: c.recommendation,
    })),
    invalidatedSpecs: result.specAudits
      .filter((s) => s.status !== 'CURRENT')
      .map((s) => ({
        status: s.status,
        specType: s.specType,
        pageTitle: s.pageTitle,
        reason: s.reason,
        pageId: s.pageId,
      })),
    signOffOwners: result.ownership.owners.slice(0, 5),
    busFactorWarning: result.ownership.busFactorWarning,
    teamworkGraphStatus: result.ownership.telemetry.status,
  };
}

/**
 * Action 2: Detect all simultaneous active ECO / NCR envelope collisions across a hardware project.
 */
export async function detectEcoCollisionsAction(payload, context) {
  console.log(`[TorqueTrace Action] detect-eco-collisions payload=${JSON.stringify(payload || {})}`);
  const overview = await getProjectOverview({
    projectKey: payload?.projectKey || null,
    cloudId: extractCloudId(context),
  });

  if (!overview.seeded) {
    return { ok: false, message: overview.message };
  }

  return {
    ok: true,
    projectKey: overview.projectKey,
    programName: overview.programName,
    programContainment: overview.containment,
    totalCollisions: overview.collisions.length,
    collisions: overview.collisions,
    invalidatedSpecsCount: overview.specAudits.filter((s) => s.status === 'INVALIDATED').length,
    invalidatedSpecs: overview.specAudits.filter((s) => s.status !== 'CURRENT'),
    teamworkGraphStatus: overview.ownership.telemetry.status,
  };
}

/**
 * Action 3: Pre-change hardware/firmware guardrail (designed for IDE coding agents via rovo:mcp + SKILL.md).
 */
export async function checkComponentPreChangeAction(payload, context) {
  console.log(`[TorqueTrace Action] check-component-pre-change payload=${JSON.stringify(payload || {})}`);
  const partOrQuery = payload?.partOrQuery;
  if (!partOrQuery) {
    return {
      ok: false,
      error: 'Missing required parameter: partOrQuery (e.g., "TCM-42", "PN-3109", or "bms_thermal_ctrl.c").',
    };
  }
  return checkComponentPreChange({
    partOrQuery,
    projectKey: payload?.projectKey || null,
    cloudId: extractCloudId(context),
  });
}

/**
 * Action 4: Resolve subsystem context owners, connected Atlassian Teams, and Bus-Factor bottlenecks via Teamwork Graph.
 */
export async function findSubsystemOwnersAction(payload, context) {
  console.log(`[TorqueTrace Action] find-subsystem-owners payload=${JSON.stringify(payload || {})}`);
  const cloudId = extractCloudId(context);
  if (payload?.issueKey) {
    const res = await analyzeIssueContext({
      issueKey: payload.issueKey,
      projectKey: payload?.projectKey || null,
      cloudId,
    });
    if (!res.seeded || !res.ownership) {
      return { ok: false, message: res.message || 'No ownership context available.' };
    }
    return {
      ok: true,
      target: res.issueKey,
      programName: res.programName,
      owners: res.ownership.owners,
      teams: res.ownership.teams,
      busFactorWarning: res.ownership.busFactorWarning,
      teamworkGraphTelemetry: res.ownership.telemetry,
    };
  }

  const res = await checkComponentPreChange({
    partOrQuery: payload?.partOrQuery || 'TCM-42',
    projectKey: payload?.projectKey || null,
    cloudId,
  });
  return {
    ok: res.ok,
    target: res.query,
    programName: res.programName,
    owners: res.requiredSignOffOwners || [],
    busFactorWarning: res.busFactorWarning || null,
    teamworkGraphStatus: res.teamworkGraphStatus || 'fallback',
  };
}

/**
 * Action 5: Generate an automotive 8D Containment & Traceability Dossier in Confluence and post summary on Jira.
 */
export async function generate8dDossierAction(payload, context) {
  console.log(`[TorqueTrace Action] generate-8d-dossier payload=${JSON.stringify(payload || {})}`);
  const issueKey = payload?.issueKey;
  if (!issueKey) {
    return { ok: false, error: 'Missing required parameter: issueKey (e.g., PROJ-12).' };
  }
  return generate8dContainmentDossier({
    issueKey,
    projectKey: payload?.projectKey || null,
    cloudId: extractCloudId(context),
  });
}
