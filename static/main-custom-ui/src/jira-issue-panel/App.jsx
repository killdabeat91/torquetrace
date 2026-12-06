import React, { useCallback, useEffect, useState } from 'react';
import { events, invoke, router, view } from '@forge/bridge';

function verdictStyle(verdict) {
  if (verdict === 'BLOCKED') return { pill: 'tt-pill-danger', color: '#c9372c' };
  if (verdict === 'AT_RISK') return { pill: 'tt-pill-warn', color: '#b65c02' };
  return { pill: 'tt-pill-success', color: '#1f845a' };
}

export default function App() {
  const [data, setData] = useState(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showBinder, setShowBinder] = useState(false);
  const [selectedNodes, setSelectedNodes] = useState([]);
  const [issueType, setIssueType] = useState('ECO');
  const [savingBind, setSavingBind] = useState(false);

  const [generating8d, setGenerating8d] = useState(false);
  const [dossierBanner, setDossierBanner] = useState(null);

  const loadAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ctx, res] = await Promise.all([
        view.getContext().catch(() => null),
        invoke('getIssueAnalysis'),
      ]);
      if (ctx?.siteUrl) {
        setSiteUrl(ctx.siteUrl.replace(/\/$/, ''));
      }
      setData(res);
      if (res?.linkedNodeIds?.length) {
        setSelectedNodes(res.linkedNodeIds);
      }
      if (res?.issueType) {
        setIssueType(res.issueType);
      }
    } catch (err) {
      setError(err?.message || 'Failed to run TorqueTrace analysis.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalysis();
    const sub = events.on('JIRA_ISSUE_CHANGED', () => {
      loadAnalysis();
    });
    return () => {
      sub.then((s) => s.unsubscribe()).catch(() => {});
    };
  }, [loadAnalysis]);

  const openPath = (relativeOrAbsoluteUrl) => {
    if (!relativeOrAbsoluteUrl) return;
    const url = relativeOrAbsoluteUrl.startsWith('http')
      ? relativeOrAbsoluteUrl
      : `${siteUrl}${relativeOrAbsoluteUrl.startsWith('/') ? '' : '/'}${relativeOrAbsoluteUrl}`;
    router.open(url);
  };

  const toggleNode = (id) => {
    setSelectedNodes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSaveBind = async () => {
    if (selectedNodes.length === 0) return;
    setSavingBind(true);
    try {
      const updated = await invoke('bindIssueToNodes', {
        nodeIds: selectedNodes,
        issueType,
        summary: data?.issueSummary || data?.issueKey,
      });
      setData(updated);
      setShowBinder(false);
    } catch (err) {
      setError(err?.message || 'Failed to bind issue to BOM parts.');
    } finally {
      setSavingBind(false);
    }
  };

  const handleGenerate8d = async () => {
    setGenerating8d(true);
    setDossierBanner(null);
    try {
      const res = await invoke('generate8dDossier', { siteBaseUrl: siteUrl });
      if (res?.ok) {
        setDossierBanner({
          ok: true,
          title: res.confluencePage?.title || res.report?.pageTitle,
          url: res.confluencePage?.url || null,
          note: res.confluenceError || 'Posted summary comment + Confluence link onto this Jira issue.',
        });
        loadAnalysis();
      } else {
        setDossierBanner({ ok: false, note: res?.message || 'Failed to generate 8D dossier.' });
      }
    } catch (err) {
      setDossierBanner({ ok: false, note: err?.message || '8D generation failed.' });
    } finally {
      setGenerating8d(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="tt-root">
        <div className="tt-card">Analyzing physical BOM lineage &amp; Atlassian Teamwork Graph…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="tt-root">
        <div className="tt-alert tt-alert-danger">
          <strong>TorqueTrace Error:</strong> {error}{' '}
          <button className="tt-btn tt-btn-sm" onClick={loadAnalysis}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data?.seeded) {
    return (
      <div className="tt-root">
        <div className="tt-alert tt-alert-warn">
          <strong>TorqueTrace BOM Not Initialized for {data?.projectKey}</strong>
          <p style={{ margin: '6px 0 0' }}>
            Open <strong>TorqueTrace BOM Graph</strong> in the left Jira project sidebar and click{' '}
            <strong>1-Click Seed EV Motorsport Program</strong> to create live ECO/NCR scenarios,
            Confluence FMEAs, and the interactive hardware graph.
          </p>
        </div>
      </div>
    );
  }

  const isAnalyzed = Boolean(data.bound || data.autoDetected);

  if (!isAnalyzed || showBinder) {
    return (
      <div className="tt-root">
        <div className="tt-card">
          <div className="tt-card-header">
            <h4 className="tt-card-title">
              Link <span className="tt-mono">{data.issueKey}</span> to Physical BOM ({data.programName})
            </h4>
            {isAnalyzed && (
              <button className="tt-btn tt-btn-sm" onClick={() => setShowBinder(false)}>
                Cancel
              </button>
            )}
          </div>
          <p style={{ marginTop: 0, color: '#5e6c84' }}>
            Select one or more hardware parts, firmware modules, or assemblies impacted by this ticket
            to unlock multi-hop blast-radius, collision detection, and Confluence FMEA drift auditing.
          </p>

          <div style={{ marginBottom: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 11 }}>Ticket Role:</span>
            {['ECO', 'NCR', 'REQUAL'].map((t) => (
              <button
                key={t}
                type="button"
                className={`tt-chip ${issueType === t ? 'selected' : ''}`}
                onClick={() => setIssueType(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="tt-chip-grid" style={{ marginBottom: 12 }}>
            {(data.bomNodes || []).map((n) => {
              const sel = selectedNodes.includes(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`tt-chip ${sel ? 'selected' : ''}`}
                  onClick={() => toggleNode(n.id)}
                >
                  <span className="tt-mono">{n.partNumber}</span>
                  <span>{n.name}</span>
                  <span style={{ color: '#5e6c84', fontSize: 10 }}>({n.revision})</span>
                </button>
              );
            })}
          </div>

          <button
            className="tt-btn tt-btn-primary"
            disabled={selectedNodes.length === 0 || savingBind}
            onClick={handleSaveBind}
          >
            {savingBind ? 'Linking & Running Graph Engine…' : `Analyze Blast Radius (${selectedNodes.length} selected)`}
          </button>
        </div>
      </div>
    );
  }

  const { containment, blastRadius, collisions, specAudits, ownership, existingReport } = data;
  const vStyle = verdictStyle(containment.verdict);
  const invalidatedCount = specAudits.filter((s) => s.status === 'INVALIDATED').length;

  return (
    <div className="tt-root">
      {/* Top Action & Verdict Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`tt-pill ${vStyle.pill}`}>{containment.verdictLabel}</span>
          <span className="tt-pill tt-pill-brand tt-mono">
            BOM: {data.linkedNodeIds.join(', ')}
          </span>
          <span className="tt-pill tt-pill-twg">
            Teamwork Graph: {ownership?.telemetry?.status === 'live' ? 'LIVE' : 'ENRICHED'}
          </span>
          {data.autoDetected && (
            <span className="tt-pill tt-pill-neutral">Auto-matched from issue text</span>
          )}
        </div>

        <div className="tt-actions-row">
          <button
            className="tt-btn tt-btn-primary tt-btn-sm"
            onClick={handleGenerate8d}
            disabled={generating8d}
          >
            {generating8d ? 'Generating 8D Dossier…' : 'Generate 8D Dossier (Confluence)'}
          </button>
          <button className="tt-btn tt-btn-sm" onClick={() => setShowBinder(true)}>
            Edit BOM Links
          </button>
          <button className="tt-btn tt-btn-sm" onClick={loadAnalysis} disabled={loading}>
            Refresh
          </button>
        </div>
      </div>

      {dossierBanner && (
        <div className={`tt-alert ${dossierBanner.ok ? 'tt-alert-success' : 'tt-alert-danger'}`}>
          <strong>{dossierBanner.ok ? '8D Containment Dossier Published: ' : 'Notice: '}</strong>
          {dossierBanner.url ? (
            <button className="tt-link-btn" onClick={() => openPath(dossierBanner.url)}>
              {dossierBanner.title} ↗
            </button>
          ) : (
            <span>{dossierBanner.title || dossierBanner.note}</span>
          )}
          {dossierBanner.url && <div style={{ fontSize: 11, marginTop: 3 }}>{dossierBanner.note}</div>}
        </div>
      )}

      {/* KPI Strip */}
      <div className="tt-kpi-grid">
        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Ship Confidence</div>
          <div className="tt-kpi-value" style={{ color: vStyle.color }}>
            {containment.score}
            <span style={{ fontSize: 13, fontWeight: 600, color: '#5e6c84' }}>/100</span>
          </div>
          <div className="tt-kpi-sub">{containment.breakdown.length} penalty factor(s)</div>
        </div>

        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Blast Radius</div>
          <div className="tt-kpi-value">{blastRadius.impactedNodes.length}</div>
          <div className="tt-kpi-sub">
            {blastRadius.maxHop} hops · {blastRadius.affectedLots.length} lot(s) affected
          </div>
        </div>

        <div className="tt-kpi-card">
          <div className="tt-kpi-label">ECO Collisions</div>
          <div
            className="tt-kpi-value"
            style={{ color: collisions.length > 0 ? '#c9372c' : '#1f845a' }}
          >
            {collisions.length}
          </div>
          <div className="tt-kpi-sub">
            {collisions.length > 0 ? 'Shared assembly overlap!' : 'No concurrent conflicts'}
          </div>
        </div>

        <div className="tt-kpi-card">
          <div className="tt-kpi-label">Invalidated Specs</div>
          <div
            className="tt-kpi-value"
            style={{ color: invalidatedCount > 0 ? '#b65c02' : '#1f845a' }}
          >
            {invalidatedCount}
          </div>
          <div className="tt-kpi-sub">of {specAudits.length} linked Confluence docs</div>
        </div>
      </div>

      {/* Active ECO / NCR Collisions */}
      {collisions.length > 0 && (
        <div className="tt-alert tt-alert-danger">
          <div style={{ fontWeight: 800, marginBottom: 6, color: '#c9372c' }}>
            ACTIVE HARDWARE ENVELOPE COLLISIONS ({collisions.length})
          </div>
          {collisions.map((c) => {
            const other = c.issueA.issueKey === data.issueKey ? c.issueB : c.issueA;
            return (
              <div
                key={c.id}
                style={{
                  background: '#ffffff',
                  border: '1px solid #fd9891',
                  borderRadius: 6,
                  padding: '8px 10px',
                  marginBottom: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="tt-pill tt-pill-danger">{c.severity}</span>
                  <button
                    className="tt-link-btn tt-mono"
                    onClick={() => openPath(`/browse/${other.issueKey}`)}
                  >
                    {other.issueKey} ↗
                  </button>
                  <span style={{ fontWeight: 600 }}>{other.summary}</span>
                </div>
                <div style={{ fontSize: 11.5, color: '#44546f', marginTop: 4 }}>
                  <strong>Shared Hardware:</strong>{' '}
                  <span className="tt-mono">
                    {c.sharedNodes.map((n) => `${n.id} (${n.name})`).join(', ')}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: '#172b4d', marginTop: 3 }}>
                  <strong>Action:</strong> {c.recommendation}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Hop Propagation Paths to Vehicle Lots */}
      <div className="tt-card">
        <div className="tt-card-header">
          <h4 className="tt-card-title">Multi-Hop Physical Propagation Paths</h4>
          <span className="tt-pill tt-pill-neutral">Index {blastRadius.blastIndex}/100</span>
        </div>
        {blastRadius.affectedLots.length > 0 ? (
          blastRadius.affectedLots.map((lot) => (
            <div key={lot.id} className="tt-path-strip">
              {lot.propagationPath.map((nodeId, idx) => (
                <React.Fragment key={`${lot.id}-${nodeId}`}>
                  <span
                    className={`tt-pill tt-mono ${
                      idx === 0
                        ? 'tt-pill-danger'
                        : idx === lot.propagationPath.length - 1
                          ? 'tt-pill-warn'
                          : 'tt-pill-brand'
                    }`}
                  >
                    {nodeId}
                  </span>
                  {idx < lot.propagationPath.length - 1 && (
                    <span style={{ color: '#5e6c84', fontWeight: 700 }}>→</span>
                  )}
                </React.Fragment>
              ))}
              <span style={{ fontSize: 11.5, color: '#5e6c84', marginLeft: 4 }}>
                ({lot.batchCode})
              </span>
            </div>
          ))
        ) : (
          <div style={{ color: '#5e6c84' }}>
            Impacted nodes: {blastRadius.impactedNodes.map((n) => n.id).join(' → ')}
          </div>
        )}
      </div>

      {/* Confluence Validation Spec Drift */}
      <div className="tt-card">
        <div className="tt-card-header">
          <h4 className="tt-card-title">Confluence FMEA &amp; Validation Spec Audit</h4>
          <span className="tt-pill tt-pill-neutral">{specAudits.length} document(s)</span>
        </div>
        {specAudits.length === 0 ? (
          <div style={{ color: '#5e6c84' }}>No Confluence validation documents linked to this envelope.</div>
        ) : (
          specAudits.map((spec) => (
            <div
              key={spec.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 10,
                padding: '7px 0',
                borderBottom: '1px solid #ebecf0',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    className={`tt-pill ${
                      spec.status === 'INVALIDATED'
                        ? 'tt-pill-danger'
                        : spec.status === 'REVIEW_REQUIRED'
                          ? 'tt-pill-warn'
                          : 'tt-pill-success'
                    }`}
                  >
                    {spec.status}
                  </span>
                  <span className="tt-pill tt-pill-neutral">{spec.specType}</span>
                  {spec.pageUrl ? (
                    <button className="tt-link-btn" onClick={() => openPath(spec.pageUrl)}>
                      {spec.pageTitle} ↗
                    </button>
                  ) : (
                    <strong>{spec.pageTitle}</strong>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: '#5e6c84', marginTop: 3 }}>{spec.reason}</div>
              </div>
              <span className="tt-mono" style={{ fontSize: 11, color: '#5e6c84', whiteSpace: 'nowrap' }}>
                v{spec.confluenceVersion}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Teamwork Graph Context Owners & Bus-Factor */}
      <div className="tt-card">
        <div className="tt-card-header">
          <h4 className="tt-card-title">Required Sign-Off Owners (Teamwork Graph)</h4>
          <span
            className={`tt-pill ${
              ownership?.busFactorWarning?.level === 'HEALTHY' ? 'tt-pill-success' : 'tt-pill-twg'
            }`}
          >
            Bus Factor: {ownership?.busFactorWarning?.busFactor ?? 1}
          </span>
        </div>
        <div style={{ fontSize: 11.5, color: '#44546f', marginBottom: 8 }}>
          {ownership?.busFactorWarning?.message}
        </div>
        <div className="tt-chip-grid">
          {(ownership?.owners || []).map((o) => (
            <span key={o.displayName} className="tt-pill tt-pill-neutral">
              <strong>{o.displayName}</strong> · {o.roles.join(', ')} (wt {o.contextScore})
              {o.twgVerified ? ' · TWG ✓' : ''}
            </span>
          ))}
        </div>
        {existingReport?.pageUrl && (
          <div style={{ marginTop: 10, fontSize: 11.5 }}>
            Latest 8D Dossier:{' '}
            <button className="tt-link-btn" onClick={() => openPath(existingReport.pageUrl)}>
              {existingReport.pageTitle} ↗
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
