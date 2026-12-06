import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router, view } from '@forge/bridge';
import BomGraphSvg from '../components/BomGraphSvg';

function verdictClass(verdict) {
  if (verdict === 'BLOCKED') return 'tt-pill-danger';
  if (verdict === 'AT_RISK') return 'tt-pill-warn';
  return 'tt-pill-success';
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
      setError(err?.message || 'Failed to seed EV Motorsport demo program.');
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
        note: res?.confluenceError || 'Published Confluence 8D Dossier & commented on Jira ticket.',
      });
    } catch (err) {
      setReportNotice({ ok: false, issueKey, note: err?.message || '8D generation failed.' });
    } finally {
      setGeneratingKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="tt-console-root">
        <div className="tt-card">Initializing TorqueTrace Hardware Context Console…</div>
      </div>
    );
  }

  // Empty / First-Run Onboarding Screen (Zero-Config 1-Click Seed for Judges!)
  if (!data?.seeded) {
    return (
      <div className="tt-console-root">
        <div className="tt-empty-hero">
          <div className="tt-pill tt-pill-brand" style={{ marginBottom: 12 }}>
            SPECIALIZED INDUSTRIES · AUTOMOTIVE &amp; EV MANUFACTURING
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 26, color: '#091e42' }}>
            TorqueTrace — Hardware ECO Blast-Radius &amp; Containment Graph
          </h1>
          <p style={{ color: '#44546f', fontSize: 14, maxWidth: 580, margin: '0 auto 20px' }}>
            Unifies your physical <strong>Bill of Materials (BOM)</strong> with live{' '}
            <strong>Jira ECO/NCRs</strong>, <strong>Confluence FMEA Validation Specs</strong>, and{' '}
            <strong>Atlassian Teamwork Graph</strong> ownership — catching simultaneous hardware
            change collisions and invalidated qualification tests before vehicles leave the bay.
          </p>

          {error && (
            <div className="tt-alert tt-alert-danger" style={{ textAlign: 'left' }}>
              <strong>Setup Error:</strong> {error}
            </div>
          )}

          {(data?.projects || []).length > 0 && (
            <div style={{ maxWidth: 360, margin: '0 auto 14px', textAlign: 'left' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#44546f',
                  marginBottom: 4,
                  textTransform: 'uppercase',
                }}
              >
                Target Jira Space / Project
              </label>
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
            style={{ padding: '11px 22px', fontSize: 14 }}
            onClick={handleSeedProgram}
            disabled={seeding || !(selectedProjectKey || data?.projectKey)}
          >
            {seeding
              ? 'Creating Live Jira ECOs, Confluence FMEAs & BOM Graph…'
              : `1-Click Seed "Apex-E26 EV Motorsport Program" in ${selectedProjectKey || data?.projectKey || 'Project'}`}
          </button>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
              marginTop: 24,
              textAlign: 'left',
            }}
          >
            <div className="tt-kpi-card">
              <div className="tt-kpi-label">1. Real Jira Issues</div>
              <div style={{ fontSize: 12 }}>Creates 4 linked ECO/NCR/Re-Qual tickets in this project.</div>
            </div>
            <div className="tt-kpi-card">
              <div className="tt-kpi-label">2. Real Confluence Specs</div>
              <div style={{ fontSize: 12 }}>Creates 3 FMEA &amp; ISO-16750 validation pages with revision drift.</div>
            </div>
            <div className="tt-kpi-card">
              <div className="tt-kpi-label">3. Rovo + MCP + TWG</div>
              <div style={{ fontSize: 12 }}>Instantly unlocks Rovo Chief Engineer, Teamwork Graph &amp; IDE MCP guardrails.</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { bom, blastRadius, collisions, specAudits, ownership, containment, reports } = data;
  const selectedNode = (bom?.nodes || []).find((n) => n.id === selectedNodeId) || bom?.nodes?.[0];
  const selectedNodeIssues = (bom?.issueBindings || []).filter((b) =>
    (b.nodeIds || []).includes(selectedNode?.id)
  );
  const selectedNodeSpecs = (specAudits || []).filter((s) =>
    (s.matchedNodeIds || []).includes(selectedNode?.id)
  );
  const invalidatedCount = (specAudits || []).filter((s) => s.status === 'INVALIDATED').length;
  const sampleEcoKey = bom?.issueBindings?.[0]?.issueKey || `${data.projectKey}-1`;

  return (
    <div className="tt-console-root">
      {/* Top Dark Industrial Telemetry Header */}
      <div className="tt-hero-bar">
        <div className="tt-hero-title-group">
          <div className="tt-hero-kicker">
            TORQUETRACE · {data.industry} · PROJECT {data.projectKey}
          </div>
          <h1 className="tt-hero-title">
            {data.programName}
            <span className={`tt-pill ${verdictClass(containment.verdict)}`}>
              {containment.verdictLabel} ({containment.score}/100)
            </span>
          </h1>
          <div className="tt-hero-sub">
            Dual-Layer Graph: Physical BOM ({bom.nodes.length} nodes, {bom.edges.length} edges) ×
            Atlassian Teamwork Graph ({ownership?.telemetry?.status === 'live' ? 'LIVE API' : 'ENRICHED'})
          </div>
        </div>

        <div className="tt-actions-row">
          {(data?.projects || []).length > 1 && (
            <select
              className="tt-select"
              style={{ width: 'auto', minWidth: 165, padding: '6px 9px', fontWeight: 600 }}
              value={selectedProjectKey || data?.projectKey || ''}
              onChange={(e) => handleProjectChange(e.target.value)}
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
              Exit Fault Sim ({simulatedNodeIds.join(', ')})
            </button>
          )}
          <button
            className="tt-btn tt-btn-ghost-dark"
            onClick={() => setShowAddPart((v) => !v)}
          >
            {showAddPart ? 'Close BOM Editor' : '+ Add BOM Part'}
          </button>
          <button
            className="tt-btn tt-btn-ghost-dark"
            onClick={handleSeedProgram}
            disabled={seeding}
          >
            {seeding ? 'Seeding…' : 'Re-Seed Demo'}
          </button>
          <button
            className="tt-btn tt-btn-ghost-dark"
            onClick={() => loadOverview(simulatedNodeIds)}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="tt-alert tt-alert-danger">
          <strong>Error:</strong> {error}
        </div>
      )}

      {seedBanner && (
        <div className="tt-alert tt-alert-success">
          <strong>Seeded Apex-E26 Motorsport Program!</strong> Created Jira tickets:{' '}
          {seedBanner.createdIssues.map((k, idx) => (
            <React.Fragment key={k}>
              <button className="tt-link-btn tt-mono" onClick={() => openPath(`/browse/${k}`)}>
                {k}
              </button>
              {idx < seedBanner.createdIssues.length - 1 ? ', ' : ''}
            </React.Fragment>
          ))}
          {seedBanner.confluenceSpace && (
            <span>
              {' '}
              · Created {seedBanner.createdSpecs.filter((s) => s.pageId).length} live Confluence FMEA/Test
              Specs in space <strong>{seedBanner.confluenceSpace.name}</strong>.
            </span>
          )}
          {seedBanner.notes?.length > 0 && (
            <div style={{ fontSize: 11, marginTop: 4 }}>{seedBanner.notes.join(' ')}</div>
          )}
        </div>
      )}

      {reportNotice && (
        <div className={`tt-alert ${reportNotice.ok ? 'tt-alert-success' : 'tt-alert-danger'}`}>
          <strong>8D Dossier ({reportNotice.issueKey}): </strong>
          {reportNotice.url ? (
            <button className="tt-link-btn" onClick={() => openPath(reportNotice.url)}>
              {reportNotice.title} ↗
            </button>
          ) : (
            <span>{reportNotice.note}</span>
          )}
        </div>
      )}

      {/* Optional Add BOM Part Form */}
      {showAddPart && (
        <form className="tt-card" onSubmit={handleAddPart}>
          <div className="tt-card-header">
            <h4 className="tt-card-title">Add Hardware Component / Firmware to Live BOM</h4>
          </div>
          <div className="tt-form-grid">
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Part Number *</label>
              <input
                className="tt-input tt-mono"
                placeholder="e.g. PN-9040"
                value={newPart.partNumber}
                onChange={(e) => setNewPart({ ...newPart, partNumber: e.target.value })}
                required
              />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Component Name *</label>
              <input
                className="tt-input"
                placeholder="e.g. Coolant Pump Impeller"
                value={newPart.name}
                onChange={(e) => setNewPart({ ...newPart, name: e.target.value })}
                required
              />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Revision</label>
              <input
                className="tt-input tt-mono"
                value={newPart.revision}
                onChange={(e) => setNewPart({ ...newPart, revision: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Category</label>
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
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Installed In (Parent Node)</label>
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
            <div>
              <label style={{ fontSize: 11, fontWeight: 700 }}>Batch Code</label>
              <input
                className="tt-input tt-mono"
                placeholder="BATCH-2026"
                value={newPart.batchCode}
                onChange={(e) => setNewPart({ ...newPart, batchCode: e.target.value })}
              />
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <button className="tt-btn tt-btn-primary" type="submit" disabled={savingPart}>
              {savingPart ? 'Saving Node…' : 'Save & Recalculate Graph'}
            </button>
          </div>
        </form>
      )}

      {/* KPI Row */}
      <div className="tt-kpi-grid">
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Containment Confidence</div>
          <div
            className="tt-kpi-value"
            style={{
              color:
                containment.verdict === 'BLOCKED'
                  ? '#c9372c'
                  : containment.verdict === 'AT_RISK'
                    ? '#b65c02'
                    : '#1f845a',
            }}
          >
            {containment.score}/100
          </div>
          <div className="tt-kpi-sub">
            {simulatedNodeIds.length > 0 ? 'Fault simulation active' : 'Live program posture'}
          </div>
        </div>
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Active ECO Collisions</div>
          <div className="tt-kpi-value" style={{ color: collisions.length > 0 ? '#c9372c' : '#1f845a' }}>
            {collisions.length}
          </div>
          <div className="tt-kpi-sub">Across {bom.issueBindings.length} bound Jira tickets</div>
        </div>
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Invalidated Confluence Specs</div>
          <div className="tt-kpi-value" style={{ color: invalidatedCount > 0 ? '#b65c02' : '#1f845a' }}>
            {invalidatedCount}
          </div>
          <div className="tt-kpi-sub">of {specAudits.length} impacted FMEA/Test docs</div>
        </div>
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Affected Vehicle Lots</div>
          <div className="tt-kpi-value">{blastRadius.affectedLots.length}</div>
          <div className="tt-kpi-sub">
            {blastRadius.affectedLots.map((l) => l.id).join(', ') || 'None'}
          </div>
        </div>
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Teamwork Graph Bus-Factor</div>
          <div className="tt-kpi-value" style={{ color: '#5e4db2' }}>
            {ownership?.busFactorWarning?.busFactor ?? 1}
          </div>
          <div className="tt-kpi-sub">
            TWG API: {ownership?.telemetry?.status === 'live' ? 'Live Connected' : 'Enriched'}
          </div>
        </div>
      </div>

      {/* Main Visual Stage: Interactive SVG Graph + Selected Node Inspector */}
      <div className="tt-graph-layout">
        <BomGraphSvg
          bom={bom}
          blastRadius={blastRadius}
          collisions={collisions}
          specAudits={specAudits}
          selectedNodeId={selectedNode?.id}
          onSelectNode={(id) => setSelectedNodeId(id)}
        />

        {/* Selected Node Inspector */}
        <div className="tt-card" style={{ marginBottom: 0 }}>
          {selectedNode ? (
            <>
              <div className="tt-card-header">
                <span className="tt-pill tt-pill-brand tt-mono">{selectedNode.partNumber}</span>
                <span className="tt-pill tt-pill-neutral tt-mono">{selectedNode.revision}</span>
              </div>
              <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>{selectedNode.name}</h3>
              <div style={{ fontSize: 11.5, color: '#5e6c84', marginBottom: 10 }}>
                <div>
                  <strong>Category:</strong> {selectedNode.category} ·{' '}
                  <strong>Criticality:</strong> {selectedNode.criticality.toUpperCase()}
                </div>
                <div>
                  <strong>Supplier:</strong> {selectedNode.supplier}
                </div>
                <div>
                  <strong>Batch / VIN:</strong> <span className="tt-mono">{selectedNode.batchCode}</span>
                </div>
                <div>
                  <strong>Owner Role:</strong> {selectedNode.subsystemOwnerHint}
                </div>
              </div>

              <button
                className={`tt-btn ${
                  simulatedNodeIds.includes(selectedNode.id) ? 'tt-btn-danger' : 'tt-btn-primary'
                }`}
                style={{ width: '100%', justifyContent: 'center', marginBottom: 12 }}
                onClick={() => handleSimulateNode(selectedNode.id)}
              >
                {simulatedNodeIds.includes(selectedNode.id)
                  ? 'Clear Fault Simulation'
                  : `Simulate Fault on ${selectedNode.partNumber}`}
              </button>

              <div style={{ fontWeight: 700, fontSize: 11, color: '#5e6c84', marginBottom: 5 }}>
                LINKED JIRA TICKETS ({selectedNodeIssues.length})
              </div>
              {selectedNodeIssues.length === 0 ? (
                <div style={{ fontSize: 11.5, color: '#5e6c84', marginBottom: 10 }}>
                  No ECO/NCR directly bound to this node.
                </div>
              ) : (
                <div style={{ marginBottom: 10 }}>
                  {selectedNodeIssues.map((b) => (
                    <div
                      key={b.issueKey}
                      style={{
                        padding: '6px 8px',
                        background: '#f7f8f9',
                        borderRadius: 6,
                        marginBottom: 5,
                        border: '1px solid #ebecf0',
                      }}
                    >
                      <button
                        className="tt-link-btn tt-mono"
                        onClick={() => openPath(`/browse/${b.issueKey}`)}
                      >
                        {b.issueKey} ↗
                      </button>{' '}
                      <span className="tt-pill tt-pill-neutral">{b.issueType}</span>
                      <div style={{ fontSize: 11, color: '#44546f', marginTop: 2 }}>{b.summary}</div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontWeight: 700, fontSize: 11, color: '#5e6c84', marginBottom: 5 }}>
                LINKED CONFLUENCE SPECS ({selectedNodeSpecs.length})
              </div>
              {selectedNodeSpecs.length === 0 ? (
                <div style={{ fontSize: 11.5, color: '#5e6c84' }}>
                  No specs directly bound to this node.
                </div>
              ) : (
                selectedNodeSpecs.map((s) => (
                  <div key={s.id} style={{ fontSize: 11.5, marginBottom: 6 }}>
                    <span
                      className={`tt-pill ${
                        s.status === 'INVALIDATED' ? 'tt-pill-danger' : 'tt-pill-success'
                      }`}
                    >
                      {s.status}
                    </span>{' '}
                    {s.pageUrl ? (
                      <button className="tt-link-btn" onClick={() => openPath(s.pageUrl)}>
                        {s.pageTitle} ↗
                      </button>
                    ) : (
                      <span>{s.pageTitle}</span>
                    )}
                  </div>
                ))
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Bottom Tabbed Intelligence Panels */}
      <div className="tt-card">
        <div className="tt-tabs">
          <button
            className={`tt-tab ${activeTab === 'collisions' ? 'active' : ''}`}
            onClick={() => setActiveTab('collisions')}
          >
            Active ECO Collisions
            <span className="tt-pill tt-pill-danger">{collisions.length}</span>
          </button>
          <button
            className={`tt-tab ${activeTab === 'specs' ? 'active' : ''}`}
            onClick={() => setActiveTab('specs')}
          >
            Confluence Spec Audit
            <span className="tt-pill tt-pill-warn">{invalidatedCount} drifted</span>
          </button>
          <button
            className={`tt-tab ${activeTab === 'twg' ? 'active' : ''}`}
            onClick={() => setActiveTab('twg')}
          >
            Teamwork Graph Owners
            <span className="tt-pill tt-pill-twg">{ownership?.owners?.length || 0}</span>
          </button>
          <button
            className={`tt-tab ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            Rovo Agent, MCP &amp; 8D Reports
            <span className="tt-pill tt-pill-brand">{reports?.length || 0} 8D</span>
          </button>
        </div>

        {/* TAB 1: Active ECO Collisions */}
        {activeTab === 'collisions' && (
          <div>
            {collisions.length === 0 ? (
              <div className="tt-alert tt-alert-success">
                No simultaneous ECO/NCR hardware collisions detected across open tickets.
              </div>
            ) : (
              <table className="tt-table">
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Colliding Jira Tickets</th>
                    <th>Shared Hardware Envelope</th>
                    <th>De-Confliction Action</th>
                    <th>8D Report</th>
                  </tr>
                </thead>
                <tbody>
                  {collisions.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span className="tt-pill tt-pill-danger">{c.severity}</span>
                        <div style={{ fontSize: 10, color: '#5e6c84', marginTop: 3 }}>
                          {c.collisionType}
                        </div>
                      </td>
                      <td>
                        <div>
                          <button
                            className="tt-link-btn tt-mono"
                            onClick={() => openPath(`/browse/${c.issueA.issueKey}`)}
                          >
                            {c.issueA.issueKey} ↗
                          </button>{' '}
                          ({c.issueA.issueType}) — {c.issueA.summary}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <button
                            className="tt-link-btn tt-mono"
                            onClick={() => openPath(`/browse/${c.issueB.issueKey}`)}
                          >
                            {c.issueB.issueKey} ↗
                          </button>{' '}
                          ({c.issueB.issueType}) — {c.issueB.summary}
                        </div>
                      </td>
                      <td className="tt-mono">
                        {c.sharedNodes.map((n) => (
                          <div key={n.id}>
                            <strong>{n.id}</strong> ({n.revision})
                          </div>
                        ))}
                      </td>
                      <td>{c.recommendation}</td>
                      <td>
                        <button
                          className="tt-btn tt-btn-primary tt-btn-sm"
                          disabled={generatingKey === c.issueA.issueKey}
                          onClick={() => handleGenerate8d(c.issueA.issueKey)}
                        >
                          {generatingKey === c.issueA.issueKey ? 'Creating…' : '8D Dossier'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 2: Confluence Spec Audit */}
        {activeTab === 'specs' && (
          <table className="tt-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Type</th>
                <th>Confluence Document</th>
                <th>Impacted Parts</th>
                <th>Revision Drift / Reason</th>
              </tr>
            </thead>
            <tbody>
              {specAudits.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span
                      className={`tt-pill ${
                        s.status === 'INVALIDATED'
                          ? 'tt-pill-danger'
                          : s.status === 'REVIEW_REQUIRED'
                            ? 'tt-pill-warn'
                            : 'tt-pill-success'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td>{s.specType}</td>
                  <td>
                    {s.pageUrl ? (
                      <button className="tt-link-btn" onClick={() => openPath(s.pageUrl)}>
                        {s.pageTitle} ↗
                      </button>
                    ) : (
                      <strong>{s.pageTitle}</strong>
                    )}
                    <div style={{ fontSize: 11, color: '#5e6c84' }}>
                      Confluence v{s.confluenceVersion} · {s.isLiveConfluencePage ? 'Live Synced' : 'Registry'}
                    </div>
                  </td>
                  <td className="tt-mono">{s.matchedNodeIds.join(', ')}</td>
                  <td>{s.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* TAB 3: Teamwork Graph Context Owners & Live Telemetry */}
        {activeTab === 'twg' && (
          <div>
            <div className="tt-alert tt-alert-twg">
              <div style={{ fontWeight: 800, color: '#5e4db2', marginBottom: 4 }}>
                Atlassian Teamwork Graph Live Telemetry ({ownership?.telemetry?.status?.toUpperCase()})
              </div>
              <div style={{ fontSize: 12 }}>
                <strong>Bus-Factor Alert:</strong> {ownership?.busFactorWarning?.message}
              </div>
              <div style={{ fontSize: 11.5, color: '#44546f', marginTop: 6 }}>
                <strong>Queries Executed:</strong>{' '}
                {(ownership?.telemetry?.queriesExecuted || [])
                  .map((q) => `${q.name} (${q.ok ? 'OK' : `HTTP ${q.status}`})`)
                  .join(' · ')}
              </div>
              {ownership?.telemetry?.schemaFieldSample?.length > 0 && (
                <div style={{ fontSize: 11, color: '#44546f', marginTop: 4 }}>
                  <strong>Live TWG Schema Fields Discovered:</strong>{' '}
                  <span className="tt-mono">{ownership.telemetry.schemaFieldSample.join(', ')}</span>
                </div>
              )}
            </div>

            <table className="tt-table">
              <thead>
                <tr>
                  <th>Sign-Off Engineer</th>
                  <th>Detected Roles</th>
                  <th>Context Weight</th>
                  <th>Evidence Artifacts</th>
                  <th>Graph Source</th>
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
                    <td className="tt-mono">{o.artifacts.join(', ')}</td>
                    <td>
                      <span className={`tt-pill ${o.twgVerified ? 'tt-pill-twg' : 'tt-pill-neutral'}`}>
                        {o.twgVerified ? 'Teamwork Graph Verified' : 'Jira/Confluence Graph'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: Rovo Agent, MCP Demo Kit & 8D Reports */}
        {activeTab === 'ai' && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12, marginBottom: 14 }}>
              <div className="tt-card" style={{ marginBottom: 0 }}>
                <h4 className="tt-card-title" style={{ marginBottom: 6 }}>
                  1. Rovo Agent + Reusable Skill (`eco-containment-audit`)
                </h4>
                <p style={{ margin: '0 0 8px', fontSize: 12, color: '#5e6c84' }}>
                  Open <strong>Rovo Chat</strong>, select <strong>TorqueTrace Chief Engineer</strong>, and test:
                </p>
                <div className="tt-code-box">
                  {`Analyze ECO blast radius and collisions for ${sampleEcoKey}, check which Confluence specs are invalidated, and tell me who must sign off.`}
                </div>
              </div>

              <div className="tt-card" style={{ marginBottom: 0 }}>
                <h4 className="tt-card-title" style={{ marginBottom: 6 }}>
                  2. Atlassian MCP (`rovo:mcp` — TorqueTrace Hardware MCP)
                </h4>
                <p style={{ margin: '0 0 8px', fontSize: 12, color: '#5e6c84' }}>
                  In <strong>Rovo Studio</strong> or an external MCP IDE agent (with our companion <code>SKILL.md</code>), ask:
                </p>
                <div className="tt-code-box">
                  {`Before I edit bms_thermal_ctrl.c to raise the coolant valve PWM ceiling on TCM-42, call check-component-pre-change in TorqueTrace Hardware MCP.`}
                </div>
              </div>
            </div>

            <h4 className="tt-card-title" style={{ marginBottom: 8 }}>
              Generated 8D Containment Dossiers ({reports?.length || 0})
            </h4>
            {(reports || []).length === 0 ? (
              <div style={{ color: '#5e6c84', fontSize: 12 }}>
                No 8D Dossiers generated yet. Click <strong>8D Dossier</strong> on any ECO collision above or from the Jira Issue Panel!
              </div>
            ) : (
              <table className="tt-table">
                <thead>
                  <tr>
                    <th>Jira Ticket</th>
                    <th>Verdict</th>
                    <th>Score</th>
                    <th>Confluence 8D Page</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td className="tt-mono">{r.issueKey}</td>
                      <td>
                        <span className={`tt-pill ${verdictClass(r.verdict)}`}>{r.verdict}</span>
                      </td>
                      <td className="tt-mono">{r.score}/100</td>
                      <td>
                        {r.pageUrl ? (
                          <button className="tt-link-btn" onClick={() => openPath(r.pageUrl)}>
                            {r.pageTitle} ↗
                          </button>
                        ) : (
                          r.pageTitle
                        )}
                      </td>
                      <td style={{ fontSize: 11, color: '#5e6c84' }}>
                        {new Date(r.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
