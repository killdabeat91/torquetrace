import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router, view } from '@forge/bridge';

export default function App() {
  const [data, setData] = useState(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Quick-Bind state for unlinked Confluence pages
  const [showLinker, setShowLinker] = useState(false);
  const [selectedProject, setSelectedProject] = useState('');
  const [specType, setSpecType] = useState('FMEA');
  const [selectedNodes, setSelectedNodes] = useState([]);

  const loadBanner = useCallback(async () => {
    setLoading(true);
    try {
      const [ctx, res] = await Promise.all([
        view.getContext().catch(() => null),
        invoke('getBannerContext'),
      ]);
      if (ctx?.siteUrl) setSiteUrl(ctx.siteUrl.replace(/\/$/, ''));
      setData(res);
      if (res?.availablePrograms?.length > 0) {
        setSelectedProject((prev) => prev || res.availablePrograms[0].projectKey);
      }
    } catch {
      setData({ linked: false, availablePrograms: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBanner();
  }, [loadBanner]);

  const handleRequalify = async () => {
    if (!data?.projectKey || !data?.specId) return;
    setSaving(true);
    try {
      const res = await invoke('requalifySpec', {
        projectKey: data.projectKey,
        specId: data.specId,
      });
      if (res?.banner) setData(res.banner);
    } finally {
      setSaving(false);
    }
  };

  const toggleNode = (id) => {
    setSelectedNodes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBindPage = async () => {
    if (!selectedProject || selectedNodes.length === 0) return;
    setSaving(true);
    try {
      const res = await invoke('bindPageToBom', {
        projectKey: selectedProject,
        specType,
        nodeIds: selectedNodes,
      });
      if (res?.banner) {
        setData(res.banner);
        setShowLinker(false);
        setSelectedNodes([]);
      }
    } finally {
      setSaving(false);
    }
  };

  const openIssue = (key) => {
    if (!siteUrl || !key) return;
    router.open(`${siteUrl}/browse/${key}`);
  };

  if (loading) {
    return (
      <div style={{ padding: '6px 12px', fontSize: 12, color: '#626f86' }}>
        TorqueTrace: Checking live BOM qualification lineage…
      </div>
    );
  }

  if (!data?.linked) {
    const programs = data?.availablePrograms || [];
    const activeProgram =
      programs.find((p) => p.projectKey === selectedProject) || programs[0] || null;

    return (
      <div
        style={{
          padding: '7px 12px',
          fontSize: 12,
          color: '#44546f',
          background: '#f7f8fa',
          border: '1px solid #dcdfe4',
          borderRadius: 7,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span>
            <strong style={{ color: '#172b4d' }}>TorqueTrace</strong> · Not bound to a hardware BOM component yet.
          </span>
          {activeProgram && (
            <button
              className="tt-btn tt-btn-sm"
              onClick={() => setShowLinker((v) => !v)}
            >
              {showLinker ? 'Close' : '+ Link Page to Hardware BOM'}
            </button>
          )}
        </div>

        {showLinker && activeProgram && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #dcdfe4' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              {programs.length > 1 && (
                <select
                  className="tt-select"
                  style={{ width: 'auto', padding: '4px 8px' }}
                  value={activeProgram.projectKey}
                  onChange={(e) => {
                    setSelectedProject(e.target.value);
                    setSelectedNodes([]);
                  }}
                >
                  {programs.map((p) => (
                    <option key={p.projectKey} value={p.projectKey}>
                      {p.projectKey} — {p.programName}
                    </option>
                  ))}
                </select>
              )}
              <select
                className="tt-select"
                style={{ width: 'auto', padding: '4px 8px' }}
                value={specType}
                onChange={(e) => setSpecType(e.target.value)}
              >
                <option value="FMEA">FMEA Safety Matrix</option>
                <option value="VALIDATION_TEST">Validation Test Protocol</option>
                <option value="WORK_INSTRUCTION">Assembly Work Instruction</option>
                <option value="HOMOLOGATION">Homologation Spec</option>
              </select>
              <button
                className="tt-btn tt-btn-primary tt-btn-sm"
                disabled={selectedNodes.length === 0 || saving}
                onClick={handleBindPage}
              >
                {saving ? 'Binding…' : `Bind to ${selectedNodes.length} Part(s)`}
              </button>
            </div>
            <div className="tt-chip-grid">
              {activeProgram.nodes.map((n) => (
                <button
                  key={n.id}
                  className={`tt-chip ${selectedNodes.includes(n.id) ? 'selected' : ''}`}
                  onClick={() => toggleNode(n.id)}
                >
                  <span className="tt-mono">{n.partNumber}</span> {n.name} ({n.revision})
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (data.kind === 'DOSSIER_8D') {
    const r = data.report;
    return (
      <div
        className="tt-alert tt-alert-twg"
        style={{
          margin: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div>
          <span className="tt-pill tt-pill-twg" style={{ marginRight: 8 }}>
            TORQUETRACE 8D DOSSIER
          </span>
          <strong>{data.programName}</strong> · Source Ticket:{' '}
          <button className="tt-link-btn tt-mono" onClick={() => openIssue(r.issueKey)}>
            {r.issueKey} ↗
          </button>{' '}
          · Snapshot Score: <strong>{r.score}/100</strong> ({r.verdict})
        </div>
      </div>
    );
  }

  const audit = data.audit;
  const isInvalid = audit?.status === 'INVALIDATED';
  const isReview = audit?.status === 'REVIEW_REQUIRED';
  const alertClass = isInvalid
    ? 'tt-alert-danger'
    : isReview
      ? 'tt-alert-warn'
      : 'tt-alert-success';
  const pillClass = isInvalid
    ? 'tt-pill-danger'
    : isReview
      ? 'tt-pill-warn'
      : 'tt-pill-success';

  return (
    <div
      className={`tt-alert ${alertClass}`}
      style={{
        margin: 0,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <div style={{ flex: 1, minWidth: 260 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
          <span className={`tt-pill ${pillClass}`}>
            {isInvalid ? '⚠ SPEC INVALIDATED' : isReview ? 'REVIEW REQUIRED' : '✓ QUALIFIED'}
          </span>
          <strong>TorqueTrace ({data.programName})</strong>
          <span className="tt-mono" style={{ fontSize: 11 }}>
            {data.specType}
          </span>
          {data.collisionsCount > 0 && (
            <span className="tt-pill tt-pill-danger">
              {data.collisionsCount} ACTIVE ECO COLLISIONS
            </span>
          )}
        </div>
        <div style={{ fontSize: 12, marginTop: 4 }}>
          {audit?.reason}{' '}
          {(audit?.revisionDrifts || []).length > 0 && (
            <span className="tt-mono" style={{ fontWeight: 700 }}>
              [
              {audit.revisionDrifts
                .map((d) => `${d.nodeId}: ${d.certifiedRevision} → ${d.currentRevision}`)
                .join(' · ')}
              ]
            </span>
          )}
        </div>
        {(data.relatedTickets || []).length > 0 && (
          <div style={{ fontSize: 11.5, marginTop: 4 }}>
            Linked Jira ECO/NCRs:{' '}
            {data.relatedTickets.map((t, idx) => (
              <React.Fragment key={t.issueKey}>
                <button className="tt-link-btn tt-mono" onClick={() => openIssue(t.issueKey)}>
                  {t.issueKey} ({t.issueType}) ↗
                </button>
                {idx < data.relatedTickets.length - 1 ? ' · ' : ''}
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      {isInvalid && (
        <button
          className="tt-btn tt-btn-primary tt-btn-sm"
          onClick={handleRequalify}
          disabled={saving}
        >
          {saving ? 'Updating Baseline…' : '✓ Mark Re-Qualified to Current BOM'}
        </button>
      )}
    </div>
  );
}
