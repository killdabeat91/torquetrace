import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router, view } from '@forge/bridge';
import { AlertIcon, BrandMark, CheckIcon, ExternalIcon, PlusIcon } from '../components/Icons';

export default function App() {
  const [data, setData] = useState(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
      <div style={{ padding: '6px 10px', fontSize: 12, color: '#626f86' }}>
        TorqueTrace · Checking hardware BOM qualification status…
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
          background: '#f7f8f9',
          border: '1px solid #dfe1e6',
          borderRadius: 4,
          fontSize: 12,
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
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#44546f' }}>
            <BrandMark size={14} />
            <strong style={{ color: '#172b4d' }}>TorqueTrace</strong>
            <span>·</span>
            <span>Not bound to a hardware BOM component</span>
          </span>
          {activeProgram && (
            <button className="tt-btn tt-btn-sm" onClick={() => setShowLinker((v) => !v)}>
              {!showLinker && <PlusIcon size={12} />}
              {showLinker ? 'Close' : 'Link to BOM'}
            </button>
          )}
        </div>

        {showLinker && activeProgram && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #dfe1e6' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              {programs.length > 1 && (
                <select
                  className="tt-select"
                  style={{ height: 28 }}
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
                style={{ height: 28 }}
                value={specType}
                onChange={(e) => setSpecType(e.target.value)}
              >
                <option value="FMEA">FMEA Safety Matrix</option>
                <option value="VALIDATION_TEST">Validation Test Protocol</option>
                <option value="WORK_INSTRUCTION">Work Instruction</option>
                <option value="HOMOLOGATION">Homologation Spec</option>
              </select>
              <button
                className="tt-btn tt-btn-primary tt-btn-sm"
                disabled={selectedNodes.length === 0 || saving}
                onClick={handleBindPage}
              >
                {saving ? 'Binding…' : `Bind ${selectedNodes.length} Part(s)`}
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
      <div className="tt-notice tt-notice-twg" style={{ margin: 0, alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span className="tt-lozenge tt-loz-twg">8D DOSSIER</span>
          <strong>{data.programName}</strong>
          <span>·</span>
          <span>
            Ticket{' '}
            <button className="tt-link tt-mono" onClick={() => openIssue(r.issueKey)}>
              {r.issueKey} <ExternalIcon />
            </button>
          </span>
          <span>·</span>
          <span className="tt-mono">
            Score {r.score}/100 ({r.verdict})
          </span>
        </div>
      </div>
    );
  }

  const audit = data.audit;
  const isInvalid = audit?.status === 'INVALIDATED';
  const isReview = audit?.status === 'REVIEW_REQUIRED';
  const noticeClass = isInvalid
    ? 'tt-notice-danger'
    : isReview
      ? 'tt-notice-warn'
      : 'tt-notice-ok';
  const lozClass = isInvalid
    ? 'tt-loz-danger-bold'
    : isReview
      ? 'tt-loz-warn'
      : 'tt-loz-ok';

  return (
    <div className={`tt-notice ${noticeClass}`} style={{ margin: 0, alignItems: 'center' }}>
      <div style={{ flex: 1, minWidth: 260 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
          <span className={`tt-lozenge ${lozClass}`}>
            {isInvalid ? <AlertIcon size={11} /> : <CheckIcon size={11} />}
            {isInvalid ? 'SPEC INVALIDATED' : isReview ? 'REVIEW REQUIRED' : 'QUALIFIED'}
          </span>
          <strong>{data.programName}</strong>
          <span className="tt-lozenge tt-loz-neutral tt-mono">{data.specType}</span>
          {data.collisionsCount > 0 && (
            <span className="tt-lozenge tt-loz-danger">
              {data.collisionsCount} Active Collisions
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
            Linked Jira tickets:{' '}
            {data.relatedTickets.map((t, idx) => (
              <React.Fragment key={t.issueKey}>
                <button className="tt-link tt-mono" onClick={() => openIssue(t.issueKey)}>
                  {t.issueKey} ({t.issueType}) <ExternalIcon />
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
          {saving ? 'Updating…' : 'Mark Re-Qualified'}
        </button>
      )}
    </div>
  );
}
