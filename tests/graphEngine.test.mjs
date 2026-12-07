import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotorsportBomBlueprint } from '../src/domain/bomSchema.js';
import {
  auditSpecInvalidation,
  build8dContainmentHtml,
  computeBlastRadius,
  computeContainmentScore,
  detectEcoCollisions,
  exportBomCsv,
  incrementRevision,
  parseBomCsv,
  validateBomDag,
} from '../src/engine/graphEngine.js';

function createSeededFixture() {
  const bom = createMotorsportBomBlueprint('EV');
  bom.issueBindings = [
    {
      issueKey: 'EV-1',
      issueType: 'ECO',
      summary: 'ECO: Swap Coolant Valve Seal PN-3109 EPDM -> FKM',
      status: 'In Progress',
      nodeIds: ['PN-3109'],
    },
    {
      issueKey: 'EV-2',
      issueType: 'ECO',
      summary: 'ECO: Raise TCM-42 Coolant Pressure +15% & BMS PWM',
      status: 'In Progress',
      nodeIds: ['TCM-42', 'FW-BMS-42'],
    },
    {
      issueKey: 'EV-3',
      issueType: 'NCR',
      summary: 'NCR: NTC Sensor PN-8841 Rev-C Drift > 110C',
      status: 'Open',
      nodeIds: ['PN-8841'],
    },
  ];
  bom.specBindings = [
    {
      id: 'SPEC-FMEA-042',
      pageId: '1001',
      pageTitle: 'FMEA-042 Thermal Matrix',
      specType: 'FMEA',
      nodeIds: ['BATT-GEN4', 'TCM-42', 'PN-8841'],
      certifiedRevisionMap: { 'BATT-GEN4': 'Rev-B', 'TCM-42': 'Rev-B', 'PN-8841': 'Rev-B' },
    },
    {
      id: 'SPEC-ISO-16750',
      pageId: '1002',
      pageTitle: 'TEST-16750 Valve Seal Thermal Shock',
      specType: 'VALIDATION_TEST',
      nodeIds: ['PN-3109', 'TCM-42', 'FW-BMS-42'],
      certifiedRevisionMap: { 'PN-3109': 'Rev-C', 'TCM-42': 'Rev-B', 'FW-BMS-42': 'v4.1.0' },
    },
    {
      id: 'SPEC-SOP-HV18',
      pageId: '1003',
      pageTitle: 'SOP-HV18 Busbar Torque',
      specType: 'WORK_INSTRUCTION',
      nodeIds: ['PN-5520', 'BDU-18', 'INV-R26'],
      certifiedRevisionMap: { 'PN-5520': 'Rev-B', 'BDU-18': 'Rev-B', 'INV-R26': 'Rev-C' },
    },
  ];
  return bom;
}

test('computeBlastRadius propagates multi-hop from PN-3109 up to LOT-07 and LOT-08', () => {
  const bom = createSeededFixture();
  const br = computeBlastRadius(bom, ['PN-3109']);

  assert.equal(br.maxHop, 3);
  assert.deepEqual(
    br.affectedLots.map((l) => l.id).sort(),
    ['LOT-07', 'LOT-08']
  );
  const lot7 = br.affectedLots.find((l) => l.id === 'LOT-07');
  assert.deepEqual(lot7.propagationPath, ['PN-3109', 'TCM-42', 'BATT-GEN4', 'LOT-07']);
  assert.ok(!br.impactedNodeIds.includes('PN-5520'));
});

test('detectEcoCollisions finds hidden TCM-42 envelope collisions between EV-1, EV-2, and NCR EV-3', () => {
  const bom = createSeededFixture();
  const collisions = detectEcoCollisions(bom, new Map());

  assert.equal(collisions.length, 3);
  assert.ok(collisions.some((c) => c.collisionType === 'ACTIVE_FAULT_ENVELOPE_CONFLICT'));
  assert.ok(collisions.some((c) => c.issueA.issueKey === 'EV-1' && c.issueB.issueKey === 'EV-2'));
});

test('auditSpecInvalidation flags drifted specs as INVALIDATED and leaves unaffected HV spec out', () => {
  const bom = createSeededFixture();
  const br = computeBlastRadius(bom, ['PN-3109']);
  const audits = auditSpecInvalidation(bom, br.impactedNodeIds, new Map());

  assert.equal(audits.length, 2);
  assert.ok(audits.every((a) => a.status === 'INVALIDATED'));
  assert.ok(audits.some((a) => a.id === 'SPEC-ISO-16750'));
  assert.ok(audits.some((a) => a.id === 'SPEC-FMEA-042'));
});

test('computeContainmentScore blocks release when critical collisions and invalidated specs exist', () => {
  const bom = createSeededFixture();
  const blastRadius = computeBlastRadius(bom, ['PN-3109']);
  const collisions = detectEcoCollisions(bom, new Map(), 'EV-1');
  const specAudits = auditSpecInvalidation(bom, blastRadius.impactedNodeIds, new Map());
  const ownership = {
    owners: [{ displayName: 'Lead Engineer', roles: ['ECO Assignee'], contextScore: 7, twgVerified: true }],
    busFactorWarning: { level: 'HIGH', busFactor: 1, message: 'Single owner bottleneck' },
    telemetry: { status: 'live' },
  };

  const containment = computeContainmentScore({ blastRadius, collisions, specAudits, ownership });
  assert.equal(containment.verdict, 'BLOCKED');
  assert.ok(containment.score < 45);

  const html = build8dContainmentHtml({
    issueKey: 'EV-1',
    issueSummary: 'ECO: Swap Coolant Valve Seal PN-3109',
    programName: bom.programName,
    analysis: { containment, blastRadius, collisions, specAudits, ownership },
    siteBaseUrl: 'https://example.atlassian.net',
  });
  assert.ok(html.includes('D1 — Cross-Functional Sign-Off Team'));
  assert.ok(html.includes('LOT-07'));
  assert.ok(html.includes('TEST-16750'));
});

test('incrementRevision handles alphabetical, semver, and build-numbered hardware revisions', () => {
  assert.equal(incrementRevision('Rev-B'), 'Rev-C');
  assert.equal(incrementRevision('Rev-Z'), 'Rev-AA');
  assert.equal(incrementRevision('v4.2.1'), 'v4.2.2');
  assert.equal(incrementRevision('Build-26.07'), 'Build-26.08');
});

test('validateBomDag accepts acyclic BOM graphs and rejects circular hardware loops', () => {
  const bom = createMotorsportBomBlueprint('EV');
  assert.equal(validateBomDag(bom.nodes, bom.edges).valid, true);

  const cyclicEdges = [...bom.edges, { from: 'LOT-07', to: 'PN-3109', relation: 'invalid_loop' }];
  const res = validateBomDag(bom.nodes, cyclicEdges);
  assert.equal(res.valid, false);
  assert.ok(res.message.includes('Circular physical BOM dependency'));
});

test('parseBomCsv and exportBomCsv round-trip PLM hardware tables cleanly', () => {
  const csv = [
    'partNumber,name,revision,category,criticality,parentPartNumber,supplier,batchCode',
    'PN-701,Turbine Pressure Valve,Rev-A,component,critical,SUB-90,AeroValves Inc,BATCH-701',
    'SUB-90,ECS Bleed Manifold,Rev-B,subassembly,critical,SYS-01,Internal,ASSY-90',
    'SYS-01,Cabin Pressurization Unit,Rev-A,system,critical,,Internal,SYS-01',
  ].join('\n');

  const parsed = parseBomCsv(csv);
  assert.equal(parsed.nodes.length, 3);
  assert.equal(parsed.edges.length, 2);
  assert.equal(validateBomDag(parsed.nodes, parsed.edges).valid, true);

  const exported = exportBomCsv(parsed);
  assert.ok(exported.includes('PN-701,Turbine Pressure Valve,Rev-A,component,critical,SUB-90'));
});

test('full-program spec audit shows SOP-HV18 CURRENT before PN-5520 bump and INVALIDATED after', () => {
  const bom = createSeededFixture();
  const allNodeIds = bom.nodes.map((n) => n.id);
  const before = auditSpecInvalidation(bom, allNodeIds, new Map());
  const sopBefore = before.find((s) => s.id === 'SPEC-SOP-HV18');
  assert.ok(sopBefore);
  assert.equal(sopBefore.status, 'CURRENT');

  const pn5520 = bom.nodes.find((n) => n.id === 'PN-5520');
  pn5520.revision = incrementRevision(pn5520.revision);
  pn5520.status = 'under_eco';

  const after = auditSpecInvalidation(bom, allNodeIds, new Map());
  const sopAfter = after.find((s) => s.id === 'SPEC-SOP-HV18');
  assert.ok(sopAfter);
  assert.equal(sopAfter.status, 'INVALIDATED');
  assert.equal(sopAfter.revisionDrifts[0].certifiedRevision, 'Rev-B');
  assert.equal(sopAfter.revisionDrifts[0].currentRevision, 'Rev-C');
});
