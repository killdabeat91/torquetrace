/**
 * TorqueTrace 1-Click Demo Program Seeder & BOM Storage Manager
 *
 * Works cleanly on ANY Jira project on ANY judge's Atlassian Cloud site:
 *  - Dynamically discovers valid issue types in the target project
 *  - Creates 4 realistic EV Motorsport ECO/NCR/Re-Qual issues in Jira + cross-links them
 *  - Discovers an accessible Confluence space and creates 3 live FMEA / Validation Spec pages
 *    (or degrades cleanly if Confluence isn't installed/configured on the tenant)
 *  - Persists the full 11-node BOM graph bound to the real Jira keys & Confluence page IDs in @forge/kvs
 */
import { kvs } from '@forge/kvs';
import {
  STORAGE_KEYS,
  createMotorsportBomBlueprint,
  normalizeProjectKey,
} from '../domain/bomSchema.js';
import {
  createConfluencePage,
  createJiraIssue,
  getCurrentUser,
  linkJiraIssues,
  listConfluenceSpaces,
  pickSafeIssueType,
} from './atlassianClient.js';

export async function getProjectBom(projectKey) {
  const key = normalizeProjectKey(projectKey);
  if (!key) return null;
  return (await kvs.get(STORAGE_KEYS.bom(key))) || null;
}

export async function saveProjectBom(projectKey, bom) {
  const key = normalizeProjectKey(projectKey);
  bom.projectKey = key;
  bom.updatedAt = new Date().toISOString();
  await kvs.set(STORAGE_KEYS.bom(key), bom);

  const index = (await kvs.get(STORAGE_KEYS.projectIndex())) || [];
  if (!index.includes(key)) {
    index.push(key);
    await kvs.set(STORAGE_KEYS.projectIndex(), index);
  }
  return bom;
}

export async function listTrackedProjects() {
  return (await kvs.get(STORAGE_KEYS.projectIndex())) || [];
}

export async function getProjectReports(projectKey) {
  const key = normalizeProjectKey(projectKey);
  return (await kvs.get(STORAGE_KEYS.reports(key))) || [];
}

export async function recordProjectReport(projectKey, report) {
  const key = normalizeProjectKey(projectKey);
  const reports = await getProjectReports(key);
  reports.unshift(report);
  await kvs.set(STORAGE_KEYS.reports(key), reports.slice(0, 20));
  return reports;
}

/**
 * 1-Click Seed EV Motorsport Program ("Apex-E26 Track Powertrain")
 * Creates live Jira issues + live Confluence specs + full BOM graph in KVS.
 */
export async function seedDemoMotorsportProgram(projectKey) {
  const key = normalizeProjectKey(projectKey);
  const currentUser = await getCurrentUser();
  const authorAccountId = currentUser?.accountId || null;
  const authorName = currentUser?.displayName || 'Lead Program Engineer';

  const taskType = await pickSafeIssueType(key, ['Task', 'Story', 'Improvement']);
  const bugType = await pickSafeIssueType(key, ['Bug', 'Incident', 'Task']);

  const tag = `[Apex-E26]`;

  // 1) Create 4 live Jira issues representing a realistic automotive ECO + Field Fault collision
  const ecoSeal = await createJiraIssue({
    projectKey: key,
    summary: `${tag} ECO: Swap Coolant Valve Seal PN-3109 from EPDM (Rev-C) to FKM (Rev-D)`,
    issueTypeId: taskType.id,
    issueTypeName: taskType.name,
    labels: ['torquetrace', 'eco', 'thermal', 'PN-3109'],
    descriptionLines: [
      'Engineering Change Order (ECO) — Apex-E26 Thermal Management Subsystem.',
      'Reason: EPDM valve seal PN-3109 Rev-C showed micro-weeping at 115C during endurance dyno run.',
      'Proposed Change: Upgrade elastomer compound to high-temp FKM (Rev-D, Batch BATCH-V409) inside Thermal Control Module TCM-42.',
      'Target Lots: Chassis Lot #07 (Track Validation Fleet) & Lot #08 (Pre-Series).',
    ],
  });

  const ecoPressure = await createJiraIssue({
    projectKey: key,
    summary: `${tag} ECO: Increase TCM-42 Coolant Loop Pressure +15% & Update BMS PWM Curve`,
    issueTypeId: taskType.id,
    issueTypeName: taskType.name,
    labels: ['torquetrace', 'eco', 'firmware', 'TCM-42', 'FW-BMS-42'],
    descriptionLines: [
      'Engineering Change Order (ECO) — Thermal Control Module TCM-42 & BMS Firmware v4.2.1.',
      'Reason: Improve peak battery pack cooling during qualifying laps by raising TCM-42 loop pressure from 2.4 bar to 2.76 bar and lifting PWM ceiling in bms_thermal_ctrl.c.',
      'Hidden Risk: Runs concurrently with PN-3109 valve seal material change on the same TCM-42 manifold.',
    ],
  });

  const ncrSensor = await createJiraIssue({
    projectKey: key,
    summary: `${tag} NCR: Trackside Fault — NTC Thermal Sensor PN-8841 Rev-C Drift >110C`,
    issueTypeId: bugType.id,
    issueTypeName: bugType.name,
    labels: ['torquetrace', 'ncr', 'containment', 'PN-8841'],
    descriptionLines: [
      'Non-Conformance Report (NCR) — Trackside Telemetry Incident on Chassis Lot #07.',
      'Observation: NTC Thermal Sensor Probe PN-8841 (Rev-C, Batch BATCH-S812) exhibited +8.4C calibration drift above 110C under sustained regen braking.',
      'Containment Impact: Feeds directly into TCM-42 & 800V Battery Pack Gen-4 over-temperature derating logic.',
    ],
  });

  const requalGate = await createJiraIssue({
    projectKey: key,
    summary: `${tag} RE-QUAL: Lot #07 Thermal Shock & HV Isolation Release Gate`,
    issueTypeId: taskType.id,
    issueTypeName: taskType.name,
    labels: ['torquetrace', 'requal', 'LOT-07', 'BATT-GEN4'],
    descriptionLines: [
      'Release Re-Qualification Gate for 800V Battery Pack Gen-4 & Chassis Lot #07.',
      'Requires clean 8D Containment Dossier, resolved ECO collisions on TCM-42, and re-signed ISO-16750 Thermal Shock protocol before shipping.',
    ],
  });

  // Wire real Jira issue links (partial — intentionally missing the hidden collision link so TorqueTrace discovers it!)
  await linkJiraIssues(ecoSeal.key, requalGate.key, 'Relates');
  await linkJiraIssues(ncrSensor.key, requalGate.key, 'Relates');

  // 2) Create 3 live Confluence Engineering Spec / FMEA pages (gracefully skipped if Confluence unavailable)
  const spaceLookup = await listConfluenceSpaces(20);
  const confluenceNotes = [];
  const createdSpecs = [];
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const specTemplates = [
    {
      id: 'SPEC-FMEA-042',
      specType: 'FMEA',
      title: `FMEA-042: Battery Pack Gen-4 Thermal Runaway & Containment Matrix [${key}]`,
      nodeIds: ['BATT-GEN4', 'TCM-42', 'PN-8841'],
      certifiedRevisionMap: {
        'BATT-GEN4': 'Rev-B',
        'TCM-42': 'Rev-B', // Stale! TCM-42 is now Rev-C
        'PN-8841': 'Rev-B', // Stale! PN-8841 is now Rev-C (fault active)
      },
      html: `<h2>FMEA-042 — 800V Battery Pack Gen-4 Thermal Safety Matrix</h2>
<p><strong>Certified Baseline:</strong> TCM-42 Rev-B · NTC Sensor PN-8841 Rev-B · Max Coolant Loop Pressure 2.4 bar.</p>
<p><strong>Failure Mode FM-12:</strong> Coolant seal weep or NTC sensor drift &gt; 5C causes delayed BMS thermal derating.</p>
<p><em>Managed &amp; audited by TorqueTrace Engineering Context Graph.</em></p>`,
    },
    {
      id: 'SPEC-ISO-16750',
      specType: 'VALIDATION_TEST',
      title: `TEST-16750: Coolant Valve Seal Pressure & Thermal Shock Protocol [${key}]`,
      nodeIds: ['PN-3109', 'TCM-42', 'FW-BMS-42'],
      certifiedRevisionMap: {
        'PN-3109': 'Rev-C', // Stale! Upgraded to Rev-D FKM
        'TCM-42': 'Rev-B', // Stale!
        'FW-BMS-42': 'v4.1.0', // Stale! Firmware now v4.2.1
      },
      html: `<h2>TEST-16750 — Thermal Shock &amp; Valve Seal Pressure Qualification</h2>
<p><strong>Qualified Hardware:</strong> Coolant Valve Seal PN-3109 (EPDM Rev-C), BMS Firmware v4.1.0, Loop Pressure 2.4 bar.</p>
<p><strong>Acceptance Criteria:</strong> Zero pressure drop over 500 cycles (-40C to +125C). Any elastomer change or pressure boost invalidates certification.</p>`,
    },
    {
      id: 'SPEC-SOP-HV18',
      specType: 'WORK_INSTRUCTION',
      title: `SOP-HV18: BDU-18 Busbar Insulation & Torque Verification [${key}]`,
      nodeIds: ['PN-5520', 'BDU-18', 'INV-R26'],
      certifiedRevisionMap: {
        'PN-5520': 'Rev-B',
        'BDU-18': 'Rev-B',
        'INV-R26': 'Rev-C',
      },
      html: `<h2>SOP-HV18 — High-Voltage Busbar Assembly Torque Spec</h2>
<p><strong>Qualified Baseline:</strong> HV Busbar Ceramic Insulator PN-5520 Rev-B, BDU-18 Rev-B, Dual-SiC Inverter INV-R26 Rev-C.</p>
<p><strong>Status:</strong> Current and unaffected by Thermal Control Module ECOs.</p>`,
    },
  ];

  const targetSpace =
    spaceLookup.spaces.find((s) => s.type === 'global' && s.status === 'current') ||
    spaceLookup.spaces[0] ||
    null;

  if (spaceLookup.available && targetSpace) {
    const uniqueSuffix = Date.now().toString().slice(-4);
    for (const tpl of specTemplates) {
      let pageRes = await createConfluencePage({
        spaceId: targetSpace.id,
        title: tpl.title,
        storageHtml: tpl.html,
      });

      // Handle duplicate title if user re-seeds in the same space
      if (!pageRes.ok && pageRes.status === 400) {
        pageRes = await createConfluencePage({
          spaceId: targetSpace.id,
          title: `${tpl.title} (#${uniqueSuffix})`,
          storageHtml: tpl.html,
        });
      }

      if (pageRes.ok && pageRes.page) {
        createdSpecs.push({
          id: tpl.id,
          pageId: String(pageRes.page.id),
          pageTitle: pageRes.page.title,
          pageUrl: pageRes.page._links?.webui ? `/wiki${pageRes.page._links.webui}` : null,
          spaceId: String(targetSpace.id),
          specType: tpl.specType,
          nodeIds: tpl.nodeIds,
          certifiedRevisionMap: tpl.certifiedRevisionMap,
          lastVerifiedAt: sevenDaysAgo,
          lastKnownVersion: pageRes.page.version?.number || 1,
          authorAccountId,
          authorName,
        });
      } else {
        confluenceNotes.push(`Could not create ${tpl.id}: ${JSON.stringify(pageRes.error)}`);
        createdSpecs.push({
          id: tpl.id,
          pageId: null,
          pageTitle: tpl.title,
          pageUrl: null,
          spaceId: String(targetSpace.id),
          specType: tpl.specType,
          nodeIds: tpl.nodeIds,
          certifiedRevisionMap: tpl.certifiedRevisionMap,
          lastVerifiedAt: sevenDaysAgo,
          lastKnownVersion: 1,
          authorAccountId,
          authorName,
        });
      }
    }
  } else {
    confluenceNotes.push(
      'Confluence space not available on this site — specs seeded in local BOM registry (install on Confluence for live page sync).'
    );
    for (const tpl of specTemplates) {
      createdSpecs.push({
        id: tpl.id,
        pageId: null,
        pageTitle: tpl.title,
        pageUrl: null,
        spaceId: null,
        specType: tpl.specType,
        nodeIds: tpl.nodeIds,
        certifiedRevisionMap: tpl.certifiedRevisionMap,
        lastVerifiedAt: sevenDaysAgo,
        lastKnownVersion: 1,
        authorAccountId,
        authorName,
      });
    }
  }

  // 3) Assemble full BOM graph bound to real Jira keys & real Confluence specs
  const bom = createMotorsportBomBlueprint(key);
  const now = new Date().toISOString();

  bom.confluenceSpaceId = targetSpace ? String(targetSpace.id) : null;
  bom.confluenceSpaceKey = targetSpace?.key || null;

  bom.issueBindings = [
    {
      issueKey: ecoSeal.key,
      issueType: 'ECO',
      summary: `${tag} ECO: Swap Coolant Valve Seal PN-3109 from EPDM (Rev-C) to FKM (Rev-D)`,
      status: 'To Do',
      nodeIds: ['PN-3109'],
      proposedChange: 'Elastomer swap EPDM -> FKM (Rev-D) inside TCM-42',
      severity: 'high',
      createdAt: now,
      updatedAt: now,
    },
    {
      issueKey: ecoPressure.key,
      issueType: 'ECO',
      summary: `${tag} ECO: Increase TCM-42 Coolant Loop Pressure +15% & Update BMS PWM Curve`,
      status: 'To Do',
      nodeIds: ['TCM-42', 'FW-BMS-42'],
      proposedChange: 'Raise loop pressure 2.4 -> 2.76 bar & update bms_thermal_ctrl.c PWM limit',
      severity: 'critical',
      createdAt: now,
      updatedAt: now,
    },
    {
      issueKey: ncrSensor.key,
      issueType: 'NCR',
      summary: `${tag} NCR: Trackside Fault — NTC Thermal Sensor PN-8841 Rev-C Drift >110C`,
      status: 'To Do',
      nodeIds: ['PN-8841'],
      proposedChange: 'Active field thermal calibration drift (+8.4C) on Batch BATCH-S812',
      severity: 'critical',
      createdAt: now,
      updatedAt: now,
    },
    {
      issueKey: requalGate.key,
      issueType: 'REQUAL',
      summary: `${tag} RE-QUAL: Lot #07 Thermal Shock & HV Isolation Release Gate`,
      status: 'To Do',
      nodeIds: ['BATT-GEN4', 'LOT-07'],
      proposedChange: 'Final release gate for Track Validation Fleet Lot #07',
      severity: 'high',
      createdAt: now,
      updatedAt: now,
    },
  ];

  bom.specBindings = createdSpecs;

  await saveProjectBom(key, bom);

  return {
    ok: true,
    projectKey: key,
    programName: bom.programName,
    createdIssues: [ecoSeal.key, ecoPressure.key, ncrSensor.key, requalGate.key],
    createdSpecs: createdSpecs.map((s) => ({
      id: s.id,
      pageId: s.pageId,
      pageTitle: s.pageTitle,
      pageUrl: s.pageUrl,
    })),
    confluenceSpace: targetSpace ? { id: targetSpace.id, key: targetSpace.key, name: targetSpace.name } : null,
    notes: confluenceNotes,
    bom,
  };
}

/**
 * Allows real teams to link ANY Jira issue to one or more BOM parts live from the UI.
 */
export async function bindIssueToBomNodes({ projectKey, issueKey, issueType = 'ECO', summary = '', nodeIds = [], proposedChange = '' }) {
  const key = normalizeProjectKey(projectKey);
  let bom = await getProjectBom(key);
  if (!bom) {
    bom = createMotorsportBomBlueprint(key);
  }
  const cleanNodeIds = Array.from(new Set(nodeIds)).filter((id) =>
    bom.nodes.some((n) => n.id === id)
  );
  const now = new Date().toISOString();
  const idx = bom.issueBindings.findIndex((b) => b.issueKey === issueKey);
  const binding = {
    issueKey,
    issueType,
    summary: summary || issueKey,
    status: 'In Progress',
    nodeIds: cleanNodeIds,
    proposedChange: proposedChange || summary || 'Linked via TorqueTrace',
    severity: issueType === 'NCR' ? 'critical' : 'high',
    createdAt: idx >= 0 ? bom.issueBindings[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) {
    bom.issueBindings[idx] = binding;
  } else {
    bom.issueBindings.unshift(binding);
  }

  // Mark linked components as under_eco / fault_active if currently nominal
  for (const nid of cleanNodeIds) {
    const node = bom.nodes.find((n) => n.id === nid);
    if (node && node.status === 'nominal') {
      node.status = issueType === 'NCR' ? 'fault_active' : 'under_eco';
      node.updatedAt = now;
    }
  }

  await saveProjectBom(key, bom);
  return { ok: true, binding, bom };
}

/**
 * Allows adding a new hardware component / sub-assembly node & parent link into the live BOM.
 */
export async function addBomNode({ projectKey, partNumber, name, revision = 'Rev-A', category = 'component', criticality = 'high', parentNodeId = null, supplier = 'Internal', batchCode = 'BATCH-NEW' }) {
  const key = normalizeProjectKey(projectKey);
  let bom = await getProjectBom(key);
  if (!bom) {
    bom = createMotorsportBomBlueprint(key);
  }
  const id = String(partNumber || '').trim().toUpperCase().replace(/\s+/g, '-');
  if (!id || !name) {
    throw new Error('partNumber and name are required');
  }
  const now = new Date().toISOString();
  const existingIdx = bom.nodes.findIndex((n) => n.id === id);
  const node = {
    id,
    partNumber: id,
    name: String(name).trim(),
    revision: String(revision || 'Rev-A').trim(),
    previousRevision: existingIdx >= 0 ? bom.nodes[existingIdx].revision : 'Rev-0',
    category,
    status: 'nominal',
    criticality,
    supplier,
    batchCode,
    subsystem: 'Custom Hardware',
    subsystemOwnerHint: 'Subsystem Engineer',
    updatedAt: now,
  };
  if (existingIdx >= 0) {
    bom.nodes[existingIdx] = { ...bom.nodes[existingIdx], ...node };
  } else {
    bom.nodes.push(node);
  }

  if (parentNodeId && bom.nodes.some((n) => n.id === parentNodeId)) {
    const exists = bom.edges.some((e) => e.from === id && e.to === parentNodeId);
    if (!exists) {
      bom.edges.push({ from: id, to: parentNodeId, relation: 'installed_in' });
    }
  }

  await saveProjectBom(key, bom);
  return { ok: true, node, bom };
}
