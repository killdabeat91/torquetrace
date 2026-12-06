/**
 * TorqueTrace — Physical BOM, ECO/NCR Binding & Confluence Spec Lineage Schema
 *
 * Stored in @forge/kvs per Jira project (`torquetrace:bom:<projectKey>`).
 * Models multi-level automotive/EV hardware architecture so TorqueTrace can run
 * deterministic multi-hop blast-radius, ECO collision, and spec-staleness analysis.
 */

export const STORAGE_KEYS = {
  bom: (projectKey) => `torquetrace:bom:${String(projectKey).toUpperCase()}`,
  reports: (projectKey) => `torquetrace:reports:${String(projectKey).toUpperCase()}`,
  projectIndex: () => 'torquetrace:projects:index',
};

export const NODE_CATEGORIES = [
  'component',
  'firmware',
  'subassembly',
  'system',
  'lot',
];

export const CRITICALITY_WEIGHT = {
  critical: 1.0,
  high: 0.75,
  medium: 0.5,
  low: 0.25,
};

/**
 * Returns the default EV Motorsport Powertrain ("Apex-E26") BOM topology blueprint.
 * Issue keys & Confluence page IDs are bound dynamically after live Jira/Confluence
 * items are created by the 1-Click Demo Seeder.
 */
export function createMotorsportBomBlueprint(projectKey) {
  const now = new Date().toISOString();
  const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();

  return {
    schemaVersion: 1,
    programName: 'Apex-E26 Track Powertrain',
    industry: 'Automotive / EV Motorsport Manufacturing',
    projectKey: String(projectKey).toUpperCase(),
    seededAt: now,
    updatedAt: now,
    nodes: [
      // Tier 0: Leaf Hardware Components & Embedded Firmware
      {
        id: 'PN-3109',
        partNumber: 'PN-3109',
        name: 'Coolant Valve Seal (FKM Upgrade)',
        revision: 'Rev-D',
        previousRevision: 'Rev-C',
        category: 'component',
        status: 'under_eco',
        criticality: 'critical',
        supplier: 'Vektor Elastomers GmbH',
        batchCode: 'BATCH-V409',
        subsystem: 'Thermal Management',
        subsystemOwnerHint: 'Thermal & Fluid Systems Lead',
        updatedAt: oneDayAgo,
      },
      {
        id: 'PN-8841',
        partNumber: 'PN-8841',
        name: 'NTC Thermal Sensor Probe',
        revision: 'Rev-C',
        previousRevision: 'Rev-B',
        category: 'component',
        status: 'fault_active',
        criticality: 'critical',
        supplier: 'Sensora Precision AG',
        batchCode: 'BATCH-S812',
        subsystem: 'Thermal Management',
        subsystemOwnerHint: 'Battery Controls Engineer',
        updatedAt: twoDaysAgo,
      },
      {
        id: 'FW-BMS-42',
        partNumber: 'FW-BMS-42',
        name: 'BMS Thermal Control Firmware (bms_thermal_ctrl.c)',
        revision: 'v4.2.1',
        previousRevision: 'v4.1.0',
        category: 'firmware',
        status: 'under_eco',
        criticality: 'critical',
        supplier: 'In-House Embedded',
        batchCode: 'REL-2026.42',
        subsystem: 'Battery Controls',
        subsystemOwnerHint: 'Embedded Firmware Lead',
        updatedAt: oneDayAgo,
      },
      {
        id: 'PN-5520',
        partNumber: 'PN-5520',
        name: 'HV Busbar Ceramic Insulator',
        revision: 'Rev-B',
        previousRevision: 'Rev-A',
        category: 'component',
        status: 'nominal',
        criticality: 'high',
        supplier: 'CeramTech Auto',
        batchCode: 'BATCH-C104',
        subsystem: 'High-Voltage Distribution',
        subsystemOwnerHint: 'HV Safety Engineer',
        updatedAt: sixDaysAgo,
      },
      // Tier 1: Sub-Assemblies
      {
        id: 'TCM-42',
        partNumber: 'TCM-42',
        name: 'Thermal Control Module',
        revision: 'Rev-C',
        previousRevision: 'Rev-B',
        category: 'subassembly',
        status: 'containment_hold',
        criticality: 'critical',
        supplier: 'Internal Assembly Line 2',
        batchCode: 'ASSY-TCM-26',
        subsystem: 'Thermal Management',
        subsystemOwnerHint: 'Powertrain Thermal Architect',
        updatedAt: oneDayAgo,
      },
      {
        id: 'BDU-18',
        partNumber: 'BDU-18',
        name: 'Battery Disconnect Unit',
        revision: 'Rev-B',
        previousRevision: 'Rev-A',
        category: 'subassembly',
        status: 'nominal',
        criticality: 'high',
        supplier: 'Internal Assembly Line 1',
        batchCode: 'ASSY-BDU-18',
        subsystem: 'High-Voltage Distribution',
        subsystemOwnerHint: 'HV Safety Engineer',
        updatedAt: sixDaysAgo,
      },
      // Tier 2: Major Vehicle Systems
      {
        id: 'BATT-GEN4',
        partNumber: 'BATT-GEN4',
        name: '800V Battery Pack Gen-4',
        revision: 'Rev-B',
        previousRevision: 'Rev-A',
        category: 'system',
        status: 'containment_hold',
        criticality: 'critical',
        supplier: 'Apex Pack Integration',
        batchCode: 'PACK-G4',
        subsystem: 'Energy Storage',
        subsystemOwnerHint: 'Chief Battery Engineer',
        updatedAt: oneDayAgo,
      },
      {
        id: 'INV-R26',
        partNumber: 'INV-R26',
        name: 'Dual-SiC Traction Inverter',
        revision: 'Rev-C',
        previousRevision: 'Rev-C',
        category: 'system',
        status: 'nominal',
        criticality: 'high',
        supplier: 'Apex Power Electronics',
        batchCode: 'INV-26',
        subsystem: 'Traction Drive',
        subsystemOwnerHint: 'Power Electronics Lead',
        updatedAt: sixDaysAgo,
      },
      // Tier 3: Production Lots / Track Chassis
      {
        id: 'LOT-07',
        partNumber: 'LOT-07',
        name: 'Chassis Lot #07 (Track Validation Fleet)',
        revision: 'Build-26.07',
        previousRevision: 'Build-26.06',
        category: 'lot',
        status: 'containment_hold',
        criticality: 'critical',
        supplier: 'Final Assembly Bay A',
        batchCode: 'VIN-E26-0701..0712',
        subsystem: 'Vehicle Program',
        subsystemOwnerHint: 'Vehicle Release Director',
        updatedAt: oneDayAgo,
      },
      {
        id: 'LOT-08',
        partNumber: 'LOT-08',
        name: 'Chassis Lot #08 (Customer Pre-Series)',
        revision: 'Build-26.08',
        previousRevision: 'Build-26.07',
        category: 'lot',
        status: 'under_eco',
        criticality: 'high',
        supplier: 'Final Assembly Bay B',
        batchCode: 'VIN-E26-0801..0824',
        subsystem: 'Vehicle Program',
        subsystemOwnerHint: 'Vehicle Release Director',
        updatedAt: oneDayAgo,
      },
      {
        id: 'LOT-09',
        partNumber: 'LOT-09',
        name: 'Chassis Lot #09 (Homologation Spares)',
        revision: 'Build-26.09',
        previousRevision: 'Build-26.08',
        category: 'lot',
        status: 'nominal',
        criticality: 'medium',
        supplier: 'Final Assembly Bay B',
        batchCode: 'VIN-E26-0901..0906',
        subsystem: 'Vehicle Program',
        subsystemOwnerHint: 'Homologation Lead',
        updatedAt: sixDaysAgo,
      },
    ],
    // Directed edges: child -> parent ("used_in") for upward physical blast-radius propagation
    edges: [
      { from: 'PN-3109', to: 'TCM-42', relation: 'installed_in' },
      { from: 'PN-8841', to: 'TCM-42', relation: 'installed_in' },
      { from: 'FW-BMS-42', to: 'TCM-42', relation: 'controls' },
      { from: 'FW-BMS-42', to: 'BATT-GEN4', relation: 'monitors' },
      { from: 'PN-5520', to: 'BDU-18', relation: 'installed_in' },
      { from: 'TCM-42', to: 'BATT-GEN4', relation: 'installed_in' },
      { from: 'BDU-18', to: 'BATT-GEN4', relation: 'installed_in' },
      { from: 'BDU-18', to: 'INV-R26', relation: 'feeds_hv' },
      { from: 'BATT-GEN4', to: 'LOT-07', relation: 'deployed_in' },
      { from: 'BATT-GEN4', to: 'LOT-08', relation: 'deployed_in' },
      { from: 'INV-R26', to: 'LOT-07', relation: 'deployed_in' },
      { from: 'INV-R26', to: 'LOT-09', relation: 'deployed_in' },
    ],
    issueBindings: [],
    specBindings: [],
  };
}

export function normalizeProjectKey(projectKey) {
  return String(projectKey || '').trim().toUpperCase();
}
