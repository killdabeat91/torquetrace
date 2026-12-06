import React, { useCallback, useEffect, useState } from 'react';
import { events, invoke, router, view } from '@forge/bridge';
import {
  AlertIcon,
  ExternalIcon,
  FileDocIcon,
  RefreshIcon,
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
      setError(err?.message || 'Failed to load TorqueTrace issue analysis.');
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
      setError(err?.message || 'Failed to link issue to BOM.');
    } finally {
      setSavingBind(false);
    }
  };

  const handleGenerate8d = async () => {
    setGenerating8d(true);
    setDossierBanner(null);
    try {
      const res = await invoke('generate8dDossier', { siteBaseUrl: siteUrl });
      setDossierBanner(res);
      await loadAnalysis();
    } catch (err) {
      setError(err?.message || 'Failed to generate 8D Containment Dossier.');
    } finally {
      setGenerating8d(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="tt-panel">
        <div className="tt-box" style={{ color: '#626f86' }}>
          Evaluating physical BOM blast radius and Teamwork Graph context…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="tt-panel">
        <div className="tt-notice tt-notice-danger">
          <div>
            <strong>TorqueTrace Error:</strong> {error}
          </div>
          <button className="tt-btn tt-btn-sm" onClick={loadAnalysis}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data?.seeded) {
    return (
      <div className="tt-panel">
        <div className="tt-notice tt-notice-twg" style={{ marginBottom: 0 }}>
          <div>
            <strong>Hardware BOM not initialized for this project.</strong> Open{' '}
            <strong>Apps → Your apps → TorqueTrace BOM Graph</strong> to seed the Apex-E26 EV
            Powertrain program.
          </div>
        </div>
      </div>
    );
  }

  const hasAnalysis = Boolean(data.bound || data.autoDetected);

  if (!hasAnalysis || showBinder) {
    return (
      <div className="tt-panel">
        <div className="tt-box" style={{ marginBottom: 0 }}>
          <div className="tt-box-head">
            <h3 className="tt-box-title">
              Link {data.issueKey} to Hardware BOM ({data.programName})
            </h3>
            {hasAnalysis && (
              <button className="tt-btn tt-btn-subtle tt-btn-sm" onClick={() => setShowBinder(false)}>
                Cancel
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 11.5, color: '#626f86', fontWeight: 600 }}>Role:</span>
            {['ECO', 'NCR', 'REQUAL'].map((t) => (
              <button
                key={t}
                className={`tt-chip ${issueType === t ? 'selected' : ''}`}
                onClick={() => setIssueType(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="tt-chip-grid" style={{ marginBottom: 12 }}>
            {(data.bomNodes || []).map((n) => (
              <button
                key={n.id}
                className={`tt-chip ${selectedNodes.includes(n.id) ? 'selected' : ''}`}
                onClick={() => toggleNode(n.id)}
              >
                <span className="tt-mono">{n.partNumber}</span> {n.name} ({n.revision})
              </button>
            ))}
          </div>
          <button
            className="tt-btn tt-btn-primary tt-btn-sm"
            disabled={selectedNodes.length === 0 || savingBind}
            onClick={handleSaveBind}
          >
            {savingBind ? 'Analyzing…' : `Link ${selectedNodes.length} BOM Node(s)`}
          </button>
        </div>
      </div>
    );
  }

  const { containment, blastRadius, collisions, specAudits, ownership, existingReport } = data;
  const invalidatedSpecs = (specAudits || []).filter((s) => s.status !== 'CURRENT');

  return (
    <div className="tt-panel">
      {/* Compact Native Issue Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span className={`tt-lozenge ${verdictLozenge(containment.verdict)}`}>
            {containment.verdictLabel}
          </span>
          <span className="tt-lozenge tt-loz-neutral tt-mono">
            Score {containment.score}/100
          </span>
          <span
            className={`tt-lozenge ${
              ownership?.telemetry?.status === 'live' ? 'tt-loz-twg' : 'tt-loz-neutral'
            }`}
          >
            TWG {ownership?.telemetry?.status === 'live' ? 'Live' : 'Active'}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            className="tt-btn tt-btn-primary tt-btn-sm"
            onClick={handleGenerate8d}
            disabled={generating8d}
          >
            <FileDocIcon />
            {generating8d ? 'Generating…' : 'Export 8D Dossier'}
          </button>
          <button className="tt-btn tt-btn-sm" onClick={() => setShowBinder(true)}>
            Edit BOM Links
          </button>
          <button className="tt-btn tt-btn-subtle tt-btn-sm" onClick={loadAnalysis} title="Refresh">
            <RefreshIcon />
          </button>
        </div>
      </div>

      {dossierBanner?.ok && (
        <div className="tt-notice tt-notice-ok">
          <div>
            <strong>8D Dossier published.</strong> Jira comment posted.{' '}
            {dossierBanner.confluencePage?.url ? (
              <button className="tt-link" onClick={() => openPath(dossierBanner.confluencePage.url)}>
                {dossierBanner.confluencePage.title} <ExternalIcon />
              </button>
            ) : (
              dossierBanner.confluenceError
            )}
          </div>
        </div>
      )}

      {/* Compact Horizontal Metric Strip */}
      <div
        className="tt-metric-rail"
        style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 10 }}
      >
        <div className="tt-metric-cell" style={{ padding: '8px 12px' }}>
          <div className="tt-metric-label">Confidence</div>
          <div className="tt-metric-value" style={{ fontSize: 17, color: scoreColor(containment.score) }}>
            {containment.score}
            <span className="tt-metric-unit"> / 100</span>
          </div>
        </div>
        <div className="tt-metric-cell" style={{ padding: '8px 12px' }}>
          <div className="tt-metric-label">Blast Radius</div>
          <div className="tt-metric-value" style={{ fontSize: 17 }}>
            {blastRadius.maxHop}
            <span className="tt-metric-unit"> hops · {blastRadius.affectedLots.length} lots</span>
          </div>
        </div>
        <div className="tt-metric-cell" style={{ padding: '8px 12px' }}>
          <div className="tt-metric-label">Collisions</div>
          <div
            className="tt-metric-value"
            style={{ fontSize: 17, color: collisions.length > 0 ? '#c9372c' : '#1f845a' }}
          >
            {collisions.length}
          </div>
        </div>
        <div className="tt-metric-cell" style={{ padding: '8px 12px' }}>
          <div className="tt-metric-label">Spec Drift</div>
          <div
            className="tt-metric-value"
            style={{ fontSize: 17, color: invalidatedSpecs.length > 0 ? '#c9372c' : '#1f845a' }}
          >
            {invalidatedSpecs.length}
          </div>
        </div>
      </div>

      {/* Active Hardware Envelope Collisions */}
      {collisions.length > 0 && (
        <div className="tt-notice tt-notice-danger" style={{ flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertIcon />
            Active Hardware Envelope Collisions ({collisions.length})
          </div>
          {collisions.map((c) => {
            const other = c.issueA.issueKey === data.issueKey ? c.issueB : c.issueA;
            return (
              <div
                key={c.id}
                style={{
                  paddingTop: 6,
                  borderTop: '1px solid rgba(174,46,36,0.16)',
                  width: '100%',
                }}
              >
                <div>
                  <span className="tt-lozenge tt-loz-danger-bold" style={{ marginRight: 6 }}>
                    {c.severity}
                  </span>
                  Collides with{' '}
                  <button
                    className="tt-link tt-mono"
                    onClick={() => openPath(`/browse/${other.issueKey}`)}
                  >
                    {other.issueKey} <ExternalIcon />
                  </button>{' '}
                  ({other.issueType}) on{' '}
                  <strong className="tt-mono">
                    {c.sharedNodes.map((n) => n.id).join(', ')}
                  </strong>
                </div>
                <div style={{ fontSize: 12, marginTop: 2 }}>{c.recommendation}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Hop Propagation Paths */}
      <div className="tt-box">
        <div className="tt-box-head">
          <h4 className="tt-box-title">Multi-Hop Propagation Paths</h4>
          <span className="tt-mono" style={{ color: '#626f86' }}>
            Index {blastRadius.blastIndex}/100
          </span>
        </div>
        {(blastRadius.affectedLots || []).length > 0 ? (
          blastRadius.affectedLots.map((lot) => (
            <div key={lot.id} className="tt-path-row">
              {lot.propagationPath.map((nodeId, idx) => (
                <React.Fragment key={`${lot.id}-${nodeId}`}>
                  <span
                    className={`tt-lozenge tt-mono ${
                      idx === 0
                        ? 'tt-loz-danger'
                        : idx === lot.propagationPath.length - 1
                          ? 'tt-loz-warn'
                          : 'tt-loz-neutral'
                    }`}
                  >
                    {nodeId}
                  </span>
                  {idx < lot.propagationPath.length - 1 && (
                    <span style={{ color: '#626f86' }}>→</span>
                  )}
                </React.Fragment>
              ))}
              <span className="tt-mono" style={{ color: '#626f86', marginLeft: 4 }}>
                {lot.batchCode}
              </span>
            </div>
          ))
        ) : (
          <div className="tt-mono" style={{ color: '#626f86' }}>
            {blastRadius.impactedNodes.map((n) => n.id).join(' → ')}
          </div>
        )}
      </div>

      {/* Confluence Spec Audit */}
      {specAudits.length > 0 && (
        <div className="tt-box">
          <div className="tt-box-head">
            <h4 className="tt-box-title">Confluence Validation Specs</h4>
            <span className="tt-mono" style={{ color: '#626f86' }}>
              {specAudits.length} linked
            </span>
          </div>
          {specAudits.map((spec) => (
            <div
              key={spec.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 8,
                padding: '6px 0',
                borderBottom: '1px solid #f1f2f4',
              }}
            >
              <div>
                <span
                  className={`tt-lozenge ${
                    spec.status === 'INVALIDATED'
                      ? 'tt-loz-danger-bold'
                      : spec.status === 'REVIEW_REQUIRED'
                        ? 'tt-loz-warn'
                        : 'tt-loz-ok'
                  }`}
                  style={{ marginRight: 6 }}
                >
                  {spec.status}
                </span>
                {spec.pageUrl ? (
                  <button className="tt-link" onClick={() => openPath(spec.pageUrl)}>
                    {spec.pageTitle} <ExternalIcon />
                  </button>
                ) : (
                  <strong>{spec.pageTitle}</strong>
                )}
                <div style={{ fontSize: 11.5, color: '#626f86', marginTop: 2 }}>{spec.reason}</div>
              </div>
              <span className="tt-mono" style={{ color: '#626f86', whiteSpace: 'nowrap' }}>
                v{spec.confluenceVersion}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Teamwork Graph Ownership */}
      <div className="tt-box" style={{ marginBottom: 0 }}>
        <div className="tt-box-head">
          <h4 className="tt-box-title">Teamwork Graph Sign-Off Owners</h4>
          <span className="tt-lozenge tt-loz-twg">
            Bus Factor {ownership?.busFactorWarning?.busFactor ?? 1}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#44546f', marginBottom: 8 }}>
          {ownership?.busFactorWarning?.message}
        </div>
        <div className="tt-chip-grid">
          {(ownership?.owners || []).slice(0, 4).map((o) => (
            <span key={o.displayName} className="tt-lozenge tt-loz-neutral">
              {o.displayName} · wt {o.contextScore}
              {o.twgVerified ? ' · TWG' : ''}
            </span>
          ))}
        </div>
        {existingReport?.pageUrl && (
          <div style={{ marginTop: 8, fontSize: 12 }}>
            Latest 8D Dossier:{' '}
            <button className="tt-link" onClick={() => openPath(existingReport.pageUrl)}>
              {existingReport.pageTitle} <ExternalIcon />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
