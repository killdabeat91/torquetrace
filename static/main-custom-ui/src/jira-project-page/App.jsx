import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke, router, view } from '@forge/bridge';
import BomGraphSvg from '../components/BomGraphSvg';
import {
  AlertIcon,
  BrandMark,
  CheckIcon,
  ExternalIcon,
  FileDocIcon,
  PlusIcon,
  RefreshIcon,
  TargetIcon,
} from '../components/Icons';

function verdictLozenge(verdict) {
  if (verdict === 'BLOCKED') return 'tt-loz-danger-bold';
  if (verdict === 'AT_RISK') return 'tt-loz-warn';
  return 'tt-loz-ok';
}

function scoreColor(score) {
  if (score < 45) return '#c9372c';
  if (score < 78) return '#e56910';
  return '#1f845a';
}

export default function App() {
  const [data, setData] = useState(null);
  const [selectedProjectKey, setSelectedProjectKey] = useState(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [seeding, setSeeding] = useState(false);
  const [seedBanner, setSeedBanner] = useState(null);

  const [selectedNodeId, setSelectedNodeId] = useState('TCM-42');
  const [simulatedNodeIds, setSimulatedNodeIds] = useState([]);
  const [activeTab, setActiveTab] = useState('collisions');

  const [showAddPart, setShowAddPart] = useState(false);
  const [newPart, setNewPart] = useState({
    partNumber: '',
    name: '',
    revision: 'Rev-A',
    category: 'component',
    criticality: 'high',
    parentNodeId: 'TCM-42',
    supplier: '',
    batchCode: '',
  });
  const [savingPart, setSavingPart] = useState(false);
  const [generatingKey, setGeneratingKey] = useState(null);
  const [reportNotice, setReportNotice] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const loadOverview = useCallback(async (simIds = null, projKey = null) => {
    setLoading(true);
    setError(null);
    try {
      const [ctx, res] = await Promise.all([
        view.getContext().catch(() => null),
        invoke('getProjectOverview', {
          simulatedNodeIds: simIds && simIds.length > 0 ? simIds : null,
          projectKey: projKey || undefined,
        }),
      ]);
      if (ctx?.siteUrl) {
        setSiteUrl(ctx.siteUrl.replace(/\/$/, ''));
      }
      setData(res);
      if (res?.projectKey) {
        setSelectedProjectKey(res.projectKey);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load TorqueTrace console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview([], null);
  }, [loadOverview]);

  const handleProjectChange = async (nextKey) => {
    setSelectedProjectKey(nextKey);
    setSimulatedNodeIds([]);
    setSeedBanner(null);
    setReportNotice(null);
    await loadOverview([], nextKey);
  };

  const openPath = (relativeOrAbsoluteUrl) => {
    if (!relativeOrAbsoluteUrl) return;
    const url = relativeOrAbsoluteUrl.startsWith('http')
      ? relativeOrAbsoluteUrl
      : `${siteUrl}${relativeOrAbsoluteUrl.startsWith('/') ? '' : '/'}${relativeOrAbsoluteUrl}`;
    router.open(url);
  };

  const handleSeedProgram = async () => {
    setSeeding(true);
    setSeedBanner(null);
    setError(null);
    try {
      const res = await invoke('seedDemoProgram', {
        projectKey: selectedProjectKey || data?.projectKey || undefined,
      });
      setData(res.overview);
      if (res.overview?.projectKey) {
        setSelectedProjectKey(res.overview.projectKey);
      }
      setSimulatedNodeIds([]);
      setSelectedNodeId('TCM-42');
      setSeedBanner(res.seedResult);
    } catch (err) {
      setError(err?.message || 'Failed to initialize demo program.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSimulateNode = async (nodeId) => {
    const next = simulatedNodeIds.includes(nodeId) ? [] : [nodeId];
    setSimulatedNodeIds(next);
    setSelectedNodeId(nodeId);
    await loadOverview(next, selectedProjectKey || data?.projectKey);
  };

  const handleClearSimulation = async () => {
    setSimulatedNodeIds([]);
    await loadOverview([], selectedProjectKey || data?.projectKey);
  };

  const handleAddPart = async (e) => {
    e.preventDefault();
    if (!newPart.partNumber || !newPart.name) return;
    setSavingPart(true);
    try {
      const updated = await invoke('addBomNode', {
        ...newPart,
        projectKey: selectedProjectKey || data?.projectKey,
      });
      setData(updated);
      setSelectedNodeId(newPart.partNumber.trim().toUpperCase());
      setShowAddPart(false);
      setNewPart({
        partNumber: '',
        name: '',
        revision: 'Rev-A',
        category: 'component',
        criticality: 'high',
        parentNodeId: 'TCM-42',
        supplier: '',
        batchCode: '',
      });
    } catch (err) {
      setError(err?.message || 'Failed to add BOM part.');
    } finally {
      setSavingPart(false);
    }
  };

  const handleGenerate8d = async (issueKey) => {
    setGeneratingKey(issueKey);
    setReportNotice(null);
    try {
      const res = await invoke('generate8dDossier', {
        issueKey,
        projectKey: selectedProjectKey || data?.projectKey,
        siteBaseUrl: siteUrl,
      });
      if (res?.overview) setData(res.overview);
      setReportNotice({
        ok: Boolean(res?.ok),
        issueKey,
        title: res?.confluencePage?.title || res?.report?.pageTitle,
        url: res?.confluencePage?.url || null,
        note: res?.confluenceError || 'Published Confluence 8D Dossier and posted Jira release-gate comment.',
      });
    } catch (err) {
      setReportNotice({ ok: false, issueKey, note: err?.message || '8D generation failed.' });
    } finally {
      setGeneratingKey(null);
    }
  };

  const copyText = (id, text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const selectedNode = useMemo(() => {
    if (!data?.bom?.nodes) return null;
    return data.bom.nodes.find((n) => n.id === selectedNodeId) || data.bom.nodes[0] || null;
  }, [data, selectedNodeId]);

  const selectedNodeIssues = useMemo(() => {
    if (!selectedNode || !data?.bom?.issueBindings) return [];
    return data.bom.issueBindings.filter((b) => (b.nodeIds || []).includes(selectedNode.id));
  }, [data, selectedNode]);

  const selectedNodeSpecs = useMemo(() => {
    if (!selectedNode || !data?.specAudits) return [];
    return data.specAudits.filter((s) => (s.matchedNodeIds || []).includes(selectedNode.id));
  }, [data, selectedNode]);

  if (loading && !data) {
    return (
      <div className="tt-console">
        <div className="tt-box" style={{ color: '#626f86' }}>
          Loading TorqueTrace hardware context…
        </div>
      </div>
    );
  }

  // Clean Architectural Onboarding State
  if (!data?.seeded) {
    return (
      <div className="tt-console">
        <div className="tt-onboarding">
          <div className="tt-onboarding-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <div className="tt-logo-mark">
                <BrandMark size={18} />
              </div>
              <div>
                <h1 className="tt-page-title">TorqueTrace</h1>
                <div style={{ fontSize: 12, color: '#626f86' }}>
                  Hardware ECO Blast-Radius, Collision Detection &amp; 8D Containment
                </div>
              </div>
            </div>
            <p style={{ margin: 0, color: '#44546f', fontSize: 13 }}>
              Connect a project&apos;s physical Bill of Materials with live Jira ECO/NCR issues,
              Confluence qualification protocols, and Atlassian Teamwork Graph ownership.
            </p>
          </div>

          <div className="tt-onboarding-body">
            {error && (
              <div className="tt-notice tt-notice-danger">
                <div>
                  <strong>Setup Error:</strong> {error}
                </div>
              </div>
            )}

            {(data?.projects || []).length > 0 && (
              <div className="tt-field" style={{ maxWidth: 380, marginBottom: 16 }}>
                <label>Target Jira Project</label>
                <select
                  className="tt-select"
                  value={selectedProjectKey || data?.projectKey || ''}
                  onChange={(e) => handleProjectChange(e.target.value)}
                >
                  {(data.projects || []).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.key} — {p.name} ({p.projectTypeKey})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              className="tt-btn tt-btn-primary"
              style={{ height: 36, padding: '0 16px' }}
              onClick={handleSeedProgram}
              disabled={seeding || !(selectedProjectKey || data?.projectKey)}
            >
              {seeding
                ? 'Provisioning Jira ECO/NCRs, Confluence Specs & BOM…'
                : `Initialize Apex-E26 EV Program in ${selectedProjectKey || data?.projectKey || 'Project'}`}
            </button>

            <hr className="tt-divider" style={{ margin: '20px 0 14px' }} />

            <div className="tt-kv-grid" style={{ gridTemplateColumns: '140px minmax(0, 1fr)' }}>
              <span className="tt-kv-k">Jira Tickets</span>
              <span className="tt-kv-v" style={{ fontWeight: 500 }}>
                4 linked work items (2 colliding thermal ECOs, 1 trackside NCR fault, 1 Lot #07 gate)
              </span>
              <span className="tt-kv-k">Confluence Specs</span>
              <span className="tt-kv-v" style={{ fontWeight: 500 }}>
                3 baseline documents (FMEA-042, TEST-16750 Thermal Shock, SOP-HV18) with revision drift
              </span>
              <span className="tt-kv-k">Platform Context</span>
              <span className="tt-kv-v" style={{ fontWeight: 500 }}>
                Live Teamwork Graph curated queries, Rovo Chief Engineer agent, and rovo:mcp tools
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { bom, blastRadius, collisions, specAudits, ownership, containment, reports } = data;
  const invalidatedCount = (specAudits || []).filter((s) => s.status === 'INVALIDATED').length;
  const twgLive = ownership?.telemetry?.status === 'live';
  const twgOkCount = (ownership?.telemetry?.queriesExecuted || []).filter((q) => q.ok).length;
  const twgTotalCount = (ownership?.telemetry?.queriesExecuted || []).length;
  const sampleEcoKey = bom?.issueBindings?.[0]?.issueKey || `${data.projectKey}-1`;

  return (
    <div className="tt-console">
      {/* Native Atlassian Clean Top Toolbar */}
      <header className="tt-topbar">
        <div className="tt-brand-group">
          <div className="tt-logo-mark">
            <BrandMark size={18} />
          </div>
          <div className="tt-title-stack">
            <div className="tt-title-row">
              <h1 className="tt-page-title">{data.programName}</h1>
              <span className={`tt-lozenge ${verdictLozenge(containment.verdict)}`}>
                {containment.verdict === 'BLOCKED'
                  ? 'BLOCKED'
                  : containment.verdict === 'AT_RISK'
                    ? 'AT RISK'
                    : 'READY'}
              </span>
              <span className={`tt-lozenge ${twgLive ? 'tt-loz-twg' : 'tt-loz-neutral'}`}>
                <span
                  className="tt-status-dot"
                  style={{ background: twgLive ? '#5e4db2' : '#626f86' }}
                />
                {twgLive ? `TWG Live (${twgOkCount}/${twgTotalCount})` : 'TWG Active'}
              </span>
            </div>
            <div className="tt-page-meta">
              <span>TorqueTrace</span>
              <span>·</span>
              <span className="tt-mono">{data.projectKey}</span>
              <span>·</span>
              <span>
                {bom.nodes.length} BOM nodes · {bom.edges.length} edges · {bom.issueBindings.length}{' '}
                linked tickets
              </span>
            </div>
          </div>
        </div>

        <div className="tt-toolbar-controls">
          {(data?.projects || []).length > 1 && (
            <select
              className="tt-select"
              style={{ maxWidth: 230 }}
              value={selectedProjectKey || data?.projectKey || ''}
              onChange={(e) => handleProjectChange(e.target.value)}
              aria-label="Target Jira Project"
            >
              {(data.projects || []).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.key} — {p.name}
                </option>
              ))}
            </select>
          )}
          {simulatedNodeIds.length > 0 && (
            <button className="tt-btn tt-btn-danger" onClick={handleClearSimulation}>
              Exit Simulation ({simulatedNodeIds.join(', ')})
            </button>
          )}
          <button className="tt-btn" onClick={() => setShowAddPart((v) => !v)}>
            <PlusIcon />
            {showAddPart ? 'Close Editor' : 'Add Part'}
          </button>
          <button className="tt-btn" onClick={handleSeedProgram} disabled={seeding}>
            {seeding ? 'Seeding…' : 'Re-Seed Demo'}
          </button>
          <button
            className="tt-btn tt-btn-subtle"
            onClick={() => loadOverview(simulatedNodeIds, selectedProjectKey || data?.projectKey)}
            title="Refresh live Jira, Confluence & Teamwork Graph data"
          >
            <RefreshIcon />
            Refresh
          </button>
        </div>
      </header>

      {/* Inline Status Notices */}
      {error && (
        <div className="tt-notice tt-notice-danger">
          <div>
            <strong>Error:</strong> {error}
          </div>
        </div>
      )}

      {seedBanner && (
        <div className="tt-notice tt-notice-ok">
          <div>
            <strong>Program initialized.</strong> Created Jira tickets{' '}
            {seedBanner.createdIssues.map((k, idx) => (
              <React.Fragment key={k}>
                <button className="tt-link tt-mono" onClick={() => openPath(`/browse/${k}`)}>
                  {k}
                </button>
                {idx < seedBanner.createdIssues.length - 1 ? ', ' : ''}
              </React.Fragment>
            ))}
            {seedBanner.confluenceSpace
              ? ` and ${seedBanner.createdSpecs.filter((s) => s.pageId).length} Confluence specs in "${seedBanner.confluenceSpace.name}".`
              : '.'}
          </div>
          <button className="tt-btn tt-btn-subtle tt-btn-sm" onClick={() => setSeedBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {reportNotice && (
        <div className={`tt-notice ${reportNotice.ok ? 'tt-notice-ok' : 'tt-notice-danger'}`}>
          <div>
            <strong>8D Containment Dossier ({reportNotice.issueKey}):</strong>{' '}
            {reportNotice.url ? (
              <button className="tt-link" onClick={() => openPath(reportNotice.url)}>
                {reportNotice.title} <ExternalIcon />
              </button>
            ) : (
              reportNotice.note
            )}
          </div>
          <button className="tt-btn tt-btn-subtle tt-btn-sm" onClick={() => setReportNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Optional Add Part Drawer */}
      {showAddPart && (
        <form className="tt-drawer-form" onSubmit={handleAddPart}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong style={{ fontSize: 12.5 }}>Add Hardware Component or Sub-Assembly</strong>
            <button type="button" className="tt-btn tt-btn-subtle tt-btn-sm" onClick={() => setShowAddPart(false)}>
              Cancel
            </button>
          </div>
          <div className="tt-form-row">
            <div className="tt-field">
              <label>Part Number</label>
              <input
                className="tt-input tt-mono"
                placeholder="PN-9204"
                value={newPart.partNumber}
                onChange={(e) => setNewPart({ ...newPart, partNumber: e.target.value })}
                required
              />
            </div>
            <div className="tt-field">
              <label>Component Name</label>
              <input
                className="tt-input"
                placeholder="Coolant Pump Impeller"
                value={newPart.name}
                onChange={(e) => setNewPart({ ...newPart, name: e.target.value })}
                required
              />
            </div>
            <div className="tt-field">
              <label>Revision</label>
              <input
                className="tt-input tt-mono"
                value={newPart.revision}
                onChange={(e) => setNewPart({ ...newPart, revision: e.target.value })}
              />
            </div>
            <div className="tt-field">
              <label>Tier</label>
              <select
                className="tt-select"
                value={newPart.category}
                onChange={(e) => setNewPart({ ...newPart, category: e.target.value })}
              >
                <option value="component">Component</option>
                <option value="firmware">Firmware</option>
                <option value="subassembly">Sub-Assembly</option>
                <option value="system">Vehicle System</option>
                <option value="lot">Production Lot</option>
              </select>
            </div>
            <div className="tt-field">
              <label>Parent Assembly</label>
              <select
                className="tt-select"
                value={newPart.parentNodeId}
                onChange={(e) => setNewPart({ ...newPart, parentNodeId: e.target.value })}
              >
                <option value="">None (Top-Level)</option>
                {bom.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.partNumber} — {n.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" className="tt-btn tt-btn-primary" disabled={savingPart}>
            {savingPart ? 'Saving…' : 'Save Node to BOM'}
          </button>
        </form>
      )}

      {/* Unified Horizontal Hairline Telemetry Rail */}
      <section className="tt-metric-rail" aria-label="Program Release Gate Telemetry">
        <div className="tt-metric-cell">
          <div className="tt-metric-label">
            <span>Containment Confidence</span>
            <span className="tt-mono" style={{ color: scoreColor(containment.score) }}>
              {containment.verdict}
            </span>
          </div>
          <div className="tt-metric-value-row">
            <span className="tt-metric-value" style={{ color: scoreColor(containment.score) }}>
              {containment.score}
            </span>
            <span className="tt-metric-unit">/ 100</span>
          </div>
          <div className="tt-score-track">
            <div
              className="tt-score-fill"
              style={{
                width: `${Math.max(4, containment.score)}%`,
                background: scoreColor(containment.score),
              }}
            />
          </div>
        </div>

        <div className="tt-metric-cell">
          <div className="tt-metric-label">ECO / NCR Collisions</div>
          <div className="tt-metric-value-row">
            <span
              className="tt-metric-value"
              style={{ color: collisions.length > 0 ? '#c9372c' : '#1f845a' }}
            >
              {collisions.length}
            </span>
            <span className="tt-metric-unit">active pairs</span>
          </div>
          <div className="tt-metric-foot">Shared hardware envelope conflicts</div>
        </div>

        <div className="tt-metric-cell">
          <div className="tt-metric-label">Invalidated Specs</div>
          <div className="tt-metric-value-row">
            <span
              className="tt-metric-value"
              style={{ color: invalidatedCount > 0 ? '#c9372c' : '#1f845a' }}
            >
              {invalidatedCount}
            </span>
            <span className="tt-metric-unit">of {specAudits.length} audited</span>
          </div>
          <div className="tt-metric-foot">Confluence FMEA / test drift</div>
        </div>

        <div className="tt-metric-cell">
          <div className="tt-metric-label">Impacted Vehicle Lots</div>
          <div className="tt-metric-value-row">
            <span className="tt-metric-value">{blastRadius.affectedLots.length}</span>
            <span className="tt-metric-unit">{blastRadius.maxHop} hops max</span>
          </div>
          <div className="tt-metric-foot tt-mono">
            {blastRadius.affectedLots.map((l) => l.id).join(', ') || 'None'}
          </div>
        </div>

        <div className="tt-metric-cell">
          <div className="tt-metric-label">TWG Sign-Off Bus Factor</div>
          <div className="tt-metric-value-row">
            <span className="tt-metric-value" style={{ color: '#5e4db2' }}>
              {ownership?.busFactorWarning?.busFactor ?? 1}
            </span>
            <span className="tt-metric-unit">
              ({ownership?.owners?.length || 0} owners)
            </span>
          </div>
          <div className="tt-metric-foot">
            Lead: {ownership?.busFactorWarning?.topOwner || 'Unassigned'} (
            {ownership?.busFactorWarning?.topOwnerSharePct || 0}%)
          </div>
        </div>
      </section>

      {/* Main Split Workspace: CAD Schematic Graph + Precision Inspector */}
      <section className="tt-workspace">
        <div className="tt-canvas-pane">
          <div className="tt-pane-header">
            <h2 className="tt-pane-title">
              Hardware BOM Lineage &amp; Blast-Radius Schematic
              {data.simulationActive && (
                <span className="tt-lozenge tt-loz-danger-bold">FAULT SIMULATION</span>
              )}
            </h2>
            <span style={{ fontSize: 11.5, color: '#626f86' }}>
              Select any node to inspect dependencies or simulate fault propagation
            </span>
          </div>

          <BomGraphSvg
            bom={bom}
            blastRadius={blastRadius}
            specAudits={specAudits}
            selectedNodeId={selectedNode?.id}
            onSelectNode={setSelectedNodeId}
          />

          <div className="tt-legend-bar">
            <div className="tt-legend-items">
              <span className="tt-legend-item">
                <span className="tt-status-dot" style={{ background: '#c9372c' }} />
                Active Fault / Origin / Hold
              </span>
              <span className="tt-legend-item">
                <span className="tt-status-dot" style={{ background: '#e56910' }} />
                Active ECO / Impacted
              </span>
              <span className="tt-legend-item">
                <span className="tt-status-dot" style={{ background: '#97a0af' }} />
                Nominal (Unaffected)
              </span>
            </div>
            <span className="tt-mono">
              Blast Index {blastRadius.blastIndex}/100 · {blastRadius.impactedNodes.length} impacted nodes
            </span>
          </div>
        </div>

        {/* Right Hardware Node Inspector */}
        {selectedNode && (
          <aside className="tt-inspector">
            <div className="tt-pane-header">
              <span className="tt-pane-title tt-mono" style={{ color: '#172b4d' }}>
                {selectedNode.partNumber}
              </span>
              <span className="tt-lozenge tt-loz-neutral tt-mono">{selectedNode.revision}</span>
            </div>

            <div className="tt-inspector-body">
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: '#172b4d', marginBottom: 8 }}>
                  {selectedNode.name}
                </div>
                <div className="tt-kv-grid">
                  <span className="tt-kv-k">Tier</span>
                  <span className="tt-kv-v" style={{ textTransform: 'capitalize' }}>
                    {selectedNode.category}
                  </span>
                  <span className="tt-kv-k">Criticality</span>
                  <span className="tt-kv-v">{selectedNode.criticality.toUpperCase()}</span>
                  <span className="tt-kv-k">Supplier</span>
                  <span className="tt-kv-v">{selectedNode.supplier}</span>
                  <span className="tt-kv-k">Batch / VIN</span>
                  <span className="tt-kv-v tt-mono">{selectedNode.batchCode}</span>
                  <span className="tt-kv-k">Role Owner</span>
                  <span className="tt-kv-v">{selectedNode.subsystemOwnerHint}</span>
                </div>
              </div>

              <button
                className={`tt-btn ${
                  simulatedNodeIds.includes(selectedNode.id) ? 'tt-btn-danger' : 'tt-btn-primary'
                }`}
                style={{ width: '100%' }}
                onClick={() => handleSimulateNode(selectedNode.id)}
              >
                <TargetIcon />
                {simulatedNodeIds.includes(selectedNode.id)
                  ? 'Reset Fault Simulation'
                  : `Simulate Fault on ${selectedNode.partNumber}`}
              </button>

              <hr className="tt-divider" />

              <div>
                <div className="tt-section-label">
                  Linked Jira Tickets ({selectedNodeIssues.length})
                </div>
                {selectedNodeIssues.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#626f86' }}>
                    No direct ticket bound to this node.
                  </div>
                ) : (
                  selectedNodeIssues.map((iss) => (
                    <div key={iss.issueKey} className="tt-mini-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button
                          className="tt-link tt-mono"
                          onClick={() => openPath(`/browse/${iss.issueKey}`)}
                        >
                          {iss.issueKey} <ExternalIcon />
                        </button>
                        <span className="tt-lozenge tt-loz-neutral">{iss.issueType}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#44546f', marginTop: 3 }}>
                        {iss.summary}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div>
                <div className="tt-section-label">
                  Confluence Qualification Specs ({selectedNodeSpecs.length})
                </div>
                {selectedNodeSpecs.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#626f86' }}>
                    No validation spec bound to this node.
                  </div>
                ) : (
                  selectedNodeSpecs.map((s) => (
                    <div key={s.id} className="tt-mini-item">
                      <div style={{ marginBottom: 3 }}>
                        <span
                          className={`tt-lozenge ${
                            s.status === 'INVALIDATED'
                              ? 'tt-loz-danger'
                              : s.status === 'REVIEW_REQUIRED'
                                ? 'tt-loz-warn'
                                : 'tt-loz-ok'
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>
                      {s.pageUrl ? (
                        <button className="tt-link" style={{ fontSize: 12 }} onClick={() => openPath(s.pageUrl)}>
                          {s.pageTitle} <ExternalIcon />
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, fontWeight: 600 }}>{s.pageTitle}</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}
      </section>

      {/* Bottom Intelligence Tabs */}
      <section className="tt-tabs-shell">
        <div className="tt-tabs-bar" role="tablist">
          <button
            className={`tt-tab-btn ${activeTab === 'collisions' ? 'active' : ''}`}
            onClick={() => setActiveTab('collisions')}
          >
            Active ECO Collisions
            <span className="tt-tab-count">{collisions.length}</span>
          </button>
          <button
            className={`tt-tab-btn ${activeTab === 'specs' ? 'active' : ''}`}
            onClick={() => setActiveTab('specs')}
          >
            Confluence Spec Audit
            <span className="tt-tab-count">{specAudits.length}</span>
          </button>
          <button
            className={`tt-tab-btn ${activeTab === 'twg' ? 'active' : ''}`}
            onClick={() => setActiveTab('twg')}
          >
            Teamwork Graph Owners
            <span className="tt-tab-count">{ownership?.owners?.length || 0}</span>
          </button>
          <button
            className={`tt-tab-btn ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            Rovo, MCP &amp; 8D Dossiers
            <span className="tt-tab-count">{reports?.length || 0}</span>
          </button>
        </div>

        <div className="tt-tab-body">
          {/* Tab 1: Active ECO Collisions */}
          {activeTab === 'collisions' && (
            <div>
              {collisions.length === 0 ? (
                <div className="tt-notice tt-notice-ok" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckIcon />
                    No simultaneous ECO or NCR collisions detected across active tickets.
                  </div>
                </div>
              ) : (
                <table className="tt-table">
                  <thead>
                    <tr>
                      <th style={{ width: 150 }}>Severity</th>
                      <th>Colliding Jira Tickets</th>
                      <th style={{ width: 185 }}>Shared Envelope</th>
                      <th>Recommended De-Confliction</th>
                      <th style={{ width: 118 }}>8D Dossier</th>
                    </tr>
                  </thead>
                  <tbody>
                    {collisions.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <span
                            className={`tt-lozenge ${
                              c.severity === 'CRITICAL' ? 'tt-loz-danger-bold' : 'tt-loz-warn'
                            }`}
                          >
                            {c.severity}
                          </span>
                          <div className="tt-mono" style={{ fontSize: 10, color: '#626f86', marginTop: 4 }}>
                            {c.collisionType}
                          </div>
                        </td>
                        <td>
                          <div>
                            <button
                              className="tt-link tt-mono"
                              onClick={() => openPath(`/browse/${c.issueA.issueKey}`)}
                            >
                              {c.issueA.issueKey} <ExternalIcon />
                            </button>{' '}
                            <span className="tt-lozenge tt-loz-neutral">{c.issueA.issueType}</span>{' '}
                            <span style={{ color: '#44546f' }}>{c.issueA.summary}</span>
                          </div>
                          <div style={{ marginTop: 6 }}>
                            <button
                              className="tt-link tt-mono"
                              onClick={() => openPath(`/browse/${c.issueB.issueKey}`)}
                            >
                              {c.issueB.issueKey} <ExternalIcon />
                            </button>{' '}
                            <span className="tt-lozenge tt-loz-neutral">{c.issueB.issueType}</span>{' '}
                            <span style={{ color: '#44546f' }}>{c.issueB.summary}</span>
                          </div>
                        </td>
                        <td className="tt-mono">
                          {c.sharedNodes.map((n) => (
                            <div key={n.id} style={{ marginBottom: 2 }}>
                              <strong>{n.id}</strong> <span style={{ color: '#626f86' }}>{n.revision}</span>
                            </div>
                          ))}
                        </td>
                        <td style={{ color: '#172b4d' }}>{c.recommendation}</td>
                        <td>
                          <button
                            className="tt-btn tt-btn-sm"
                            disabled={generatingKey === c.issueA.issueKey}
                            onClick={() => handleGenerate8d(c.issueA.issueKey)}
                          >
                            <FileDocIcon />
                            {generatingKey === c.issueA.issueKey ? 'Exporting…' : 'Export 8D'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Tab 2: Confluence Spec Audit */}
          {activeTab === 'specs' && (
            <table className="tt-table">
              <thead>
                <tr>
                  <th style={{ width: 130 }}>Status</th>
                  <th style={{ width: 140 }}>Spec Type</th>
                  <th>Confluence Document</th>
                  <th style={{ width: 190 }}>Impacted Parts</th>
                  <th>Revision Drift / Audit Finding</th>
                </tr>
              </thead>
              <tbody>
                {specAudits.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span
                        className={`tt-lozenge ${
                          s.status === 'INVALIDATED'
                            ? 'tt-loz-danger-bold'
                            : s.status === 'REVIEW_REQUIRED'
                              ? 'tt-loz-warn'
                              : 'tt-loz-ok'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="tt-mono">{s.specType}</td>
                    <td>
                      {s.pageUrl ? (
                        <button className="tt-link" onClick={() => openPath(s.pageUrl)}>
                          {s.pageTitle} <ExternalIcon />
                        </button>
                      ) : (
                        <strong>{s.pageTitle}</strong>
                      )}
                      <div style={{ fontSize: 11, color: '#626f86', marginTop: 2 }}>
                        Confluence v{s.confluenceVersion} · {s.isLiveConfluencePage ? 'Live synced' : 'Local registry'}
                      </div>
                    </td>
                    <td className="tt-mono">{s.matchedNodeIds.join(', ')}</td>
                    <td>
                      <div>{s.reason}</div>
                      {s.revisionDrifts?.length > 0 && (
                        <div className="tt-mono" style={{ color: '#ae2e24', marginTop: 3 }}>
                          {s.revisionDrifts
                            .map((d) => `${d.nodeId}: ${d.certifiedRevision} → ${d.currentRevision}`)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Tab 3: Teamwork Graph Owners */}
          {activeTab === 'twg' && (
            <div>
              <div className="tt-notice tt-notice-twg">
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 3 }}>
                    Atlassian Teamwork Graph Live Telemetry ({ownership?.telemetry?.status?.toUpperCase()})
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <strong>Bus-Factor Assessment:</strong> {ownership?.busFactorWarning?.message}
                  </div>
                  <div className="tt-mono" style={{ fontSize: 11, color: '#44546f', marginTop: 5 }}>
                    Queries:{' '}
                    {(ownership?.telemetry?.queriesExecuted || [])
                      .map((q) => `${q.name} (${q.ok ? 'OK' : `HTTP ${q.status}`})`)
                      .join(' · ')}
                  </div>
                </div>
              </div>

              <table className="tt-table">
                <thead>
                  <tr>
                    <th>Sign-Off Engineer</th>
                    <th>Detected Roles</th>
                    <th style={{ width: 110 }}>Context Wt</th>
                    <th>Evidence Artifacts</th>
                    <th style={{ width: 185 }}>Verification Source</th>
                  </tr>
                </thead>
                <tbody>
                  {(ownership?.owners || []).map((o) => (
                    <tr key={o.displayName}>
                      <td>
                        <strong>{o.displayName}</strong>
                      </td>
                      <td>{o.roles.join(', ')}</td>
                      <td className="tt-mono">{o.contextScore}</td>
                      <td className="tt-mono" style={{ color: '#44546f' }}>
                        {o.artifacts.join(', ')}
                      </td>
                      <td>
                        <span className={`tt-lozenge ${o.twgVerified ? 'tt-loz-twg' : 'tt-loz-neutral'}`}>
                          {o.twgVerified ? 'Teamwork Graph Verified' : 'Jira / Confluence Graph'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 4: Rovo, MCP & 8D Reports */}
          {activeTab === 'ai' && (
            <div>
              <div className="tt-section-label">Rovo Agent &amp; Atlassian MCP Test Prompts</div>
              {[
                {
                  id: 'mcp1',
                  title: 'Firmware Pre-Change Guardrail (Rovo Chief Engineer / rovo:mcp)',
                  text: 'Before I raise the coolant valve PWM ceiling in bms_thermal_ctrl.c for TCM-42, check TorqueTrace for any active field faults, ECO collisions, or invalidated FMEAs.',
                },
                {
                  id: 'rovo1',
                  title: 'ECO Release-Gate Audit (Rovo Skill: eco-containment-audit)',
                  text: `Analyze ECO blast radius and collisions for ${sampleEcoKey}, check invalidated Confluence specs, and identify Teamwork Graph sign-off owners.`,
                },
              ].map((p) => (
                <div key={p.id} className="tt-prompt-card">
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#172b4d' }}>{p.title}</div>
                  <div className="tt-prompt-code">
                    <span>{p.text}</span>
                    <button
                      className="tt-btn tt-btn-sm"
                      onClick={() => copyText(p.id, p.text)}
                    >
                      {copiedId === p.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              ))}

              <div className="tt-section-label" style={{ marginTop: 16 }}>
                Published 8D Containment Dossiers ({reports?.length || 0})
              </div>
              {(reports || []).length === 0 ? (
                <div style={{ fontSize: 12, color: '#626f86' }}>
                  No 8D dossiers published yet. Click <strong>Export 8D</strong> on any collision row or ask TorqueTrace Chief Engineer in Rovo Chat.
                </div>
              ) : (
                <table className="tt-table">
                  <thead>
                    <tr>
                      <th style={{ width: 100 }}>Issue</th>
                      <th style={{ width: 110 }}>Verdict</th>
                      <th style={{ width: 90 }}>Score</th>
                      <th>Confluence 8D Page</th>
                      <th style={{ width: 160 }}>Published (UTC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((r) => (
                      <tr key={r.id}>
                        <td className="tt-mono">{r.issueKey}</td>
                        <td>
                          <span className={`tt-lozenge ${verdictLozenge(r.verdict)}`}>
                            {r.verdict}
                          </span>
                        </td>
                        <td className="tt-mono">{r.score}/100</td>
                        <td>
                          {r.pageUrl ? (
                            <button className="tt-link" onClick={() => openPath(r.pageUrl)}>
                              {r.pageTitle} <ExternalIcon />
                            </button>
                          ) : (
                            r.pageTitle
                          )}
                        </td>
                        <td className="tt-mono" style={{ color: '#626f86' }}>
                          {r.createdAt.slice(0, 19).replace('T', ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
