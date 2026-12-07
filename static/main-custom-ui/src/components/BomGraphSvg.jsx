import React, { useMemo } from 'react';

const TIER_COLUMNS = [
  { key: 'leaf', title: '01 · Components & Firmware', categories: ['component', 'firmware'], x: 16 },
  { key: 'subassembly', title: '02 · Sub-Assemblies', categories: ['subassembly'], x: 254 },
  { key: 'system', title: '03 · Vehicle Systems', categories: ['system'], x: 492 },
  { key: 'lot', title: '04 · Production Lots', categories: ['lot'], x: 730 },
];

const NODE_W = 204;
const NODE_H = 74;
const ROW_GAP = 14;
const TOP_OFFSET = 42;

function nodeVisualState(status, isOrigin, isImpacted) {
  if (isOrigin || status === 'fault_active') {
    return {
      accent: '#c9372c',
      border: '#e26d63',
      bg: '#fff9f8',
      tagBg: '#ffeceb',
      tagInk: '#ae2e24',
      label: isOrigin ? 'ORIGIN' : 'FAULT',
    };
  }
  if (status === 'containment_hold') {
    return {
      accent: '#c9372c',
      border: '#e5a49f',
      bg: '#ffffff',
      tagBg: '#ffeceb',
      tagInk: '#ae2e24',
      label: 'HOLD',
    };
  }
  if (status === 'under_eco' || isImpacted) {
    return {
      accent: '#e56910',
      border: '#e8b68c',
      bg: '#ffffff',
      tagBg: '#fff7d6',
      tagInk: '#974f0c',
      label: isImpacted ? 'IMPACTED' : 'ECO',
    };
  }
  return {
    accent: '#97a0af',
    border: '#dfe1e6',
    bg: '#ffffff',
    tagBg: '#f1f2f4',
    tagInk: '#44546f',
    label: 'NOMINAL',
  };
}

export default function BomGraphSvg({
  bom,
  blastRadius,
  specAudits = [],
  selectedNodeId,
  onSelectNode,
}) {
  const layout = useMemo(() => {
    const nodes = bom?.nodes || [];
    const positions = new Map();
    let maxRows = 1;

    TIER_COLUMNS.forEach((col) => {
      const colNodes = nodes.filter((n) => col.categories.includes(n.category));
      maxRows = Math.max(maxRows, colNodes.length);
      colNodes.forEach((node, idx) => {
        positions.set(node.id, {
          x: col.x,
          y: TOP_OFFSET + idx * (NODE_H + ROW_GAP),
          node,
        });
      });
    });

    const width = 950;
    const height = Math.max(352, TOP_OFFSET + maxRows * (NODE_H + ROW_GAP) + 18);
    return { positions, width, height };
  }, [bom]);

  const originSet = useMemo(() => new Set(blastRadius?.originNodeIds || []), [blastRadius]);
  const impactedSet = useMemo(() => new Set(blastRadius?.impactedNodeIds || []), [blastRadius]);
  const impactedEdges = useMemo(() => new Set(blastRadius?.impactedEdgeKeys || []), [blastRadius]);

  const issueCountByNode = useMemo(() => {
    const map = new Map();
    for (const b of bom?.issueBindings || []) {
      for (const nid of b.nodeIds || []) {
        map.set(nid, (map.get(nid) || 0) + 1);
      }
    }
    return map;
  }, [bom]);

  const staleSpecByNode = useMemo(() => {
    const map = new Map();
    for (const s of specAudits) {
      if (s.status !== 'INVALIDATED') continue;
      for (const nid of s.matchedNodeIds || []) {
        map.set(nid, (map.get(nid) || 0) + 1);
      }
    }
    return map;
  }, [specAudits]);

  return (
    <div className="tt-svg-stage">
      <svg
        width="100%"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{ minWidth: 660, display: 'block' }}
        role="group"
        aria-label="Hardware BOM Schematic Blast-Radius Graph"
      >
        <defs>
          {/* Architectural CAD dot-grid background */}
          <pattern id="tt-cad-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.85" fill="#dfe1e6" />
          </pattern>
          <marker
            id="tt-arrow-idle"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#b3bac5" />
          </marker>
          <marker
            id="tt-arrow-hot"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto"
          >
            <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#c9372c" />
          </marker>
        </defs>

        {/* Drafting grid canvas */}
        <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#tt-cad-grid)" />

        {/* Column Tier Headers (Hairline Technical Rails) */}
        {TIER_COLUMNS.map((col) => (
          <g key={col.key}>
            <text
              x={col.x + 2}
              y={22}
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.06em"
              fill="#626f86"
              fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
            >
              {col.title.toUpperCase()}
            </text>
            <line
              x1={col.x}
              y1={30}
              x2={col.x + NODE_W}
              y2={30}
              stroke="#dfe1e6"
              strokeWidth="1"
            />
          </g>
        ))}

        {/* Directed BOM Signal Lines */}
        {(bom?.edges || []).map((edge) => {
          const fromPos = layout.positions.get(edge.from);
          const toPos = layout.positions.get(edge.to);
          if (!fromPos || !toPos) return null;

          const x1 = fromPos.x + NODE_W;
          const y1 = fromPos.y + NODE_H / 2;
          const x2 = toPos.x;
          const y2 = toPos.y + NODE_H / 2;
          const dx = Math.max(36, (x2 - x1) * 0.48);
          const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

          const isImpacted = impactedEdges.has(`${edge.from}->${edge.to}`);
          return (
            <g key={`${edge.from}->${edge.to}`}>
              <path
                d={d}
                fill="none"
                stroke={isImpacted ? '#c9372c' : '#c1c7d0'}
                strokeWidth={isImpacted ? 2 : 1.25}
                className={isImpacted ? 'tt-edge-active' : ''}
                markerEnd={isImpacted ? 'url(#tt-arrow-hot)' : 'url(#tt-arrow-idle)'}
                opacity={impactedSet.size > 0 && !isImpacted ? 0.38 : 1}
              />
            </g>
          );
        })}

        {/* Hardware Schematic Nodes */}
        {Array.from(layout.positions.values()).map(({ x, y, node }) => {
          const isOrigin = originSet.has(node.id);
          const isImpacted = impactedSet.has(node.id);
          const isSelected = selectedNodeId === node.id;
          const vis = nodeVisualState(node.status, isOrigin, isImpacted);
          const issueCount = issueCountByNode.get(node.id) || 0;
          const staleCount = staleSpecByNode.get(node.id) || 0;
          const dimmed = impactedSet.size > 0 && !isImpacted && !isSelected;
          const partNumber = String(node.partNumber || node.id || '');
          const nodeName = String(node.name || partNumber);
          const batchCode = String(node.batchCode || node.supplier || 'N/A');
          const shortRev = String(node.revision || '').replace(/^Build-/i, 'B');
          const displayPart = partNumber.length > 11 ? `${partNumber.slice(0, 10)}…` : partNumber;
          const revX = 12 + displayPart.length * 6.6 + 5;
          const maxRevChars = Math.max(0, Math.floor((NODE_W - 64 - revX) / 6.2));
          const displayRev =
            maxRevChars >= 3
              ? shortRev.length > maxRevChars
                ? `${shortRev.slice(0, maxRevChars - 1)}…`
                : shortRev
              : '';

          const hasIn = (bom?.edges || []).some((e) => e.to === node.id);
          const hasOut = (bom?.edges || []).some((e) => e.from === node.id);

          return (
            <g
              key={node.id}
              transform={`translate(${x}, ${y})`}
              role="button"
              tabIndex={0}
              aria-label={`Select BOM node ${partNumber} ${nodeName} ${shortRev}`}
              style={{ cursor: 'pointer', opacity: dimmed ? 0.48 : 1, outline: 'none' }}
              onClick={() => onSelectNode(node.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNode(node.id);
                }
              }}
            >
              {/* Selection focus ring */}
              {isSelected && (
                <rect
                  x={-3}
                  y={-3}
                  width={NODE_W + 6}
                  height={NODE_H + 6}
                  rx={6}
                  fill="none"
                  stroke="#0c66e4"
                  strokeWidth={2}
                />
              )}

              {/* Card Body */}
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={4}
                fill={vis.bg}
                stroke={isSelected ? '#0c66e4' : vis.border}
                strokeWidth={isSelected ? 1.5 : 1}
              />

              {/* Crisp 3px left status rail */}
              <rect
                x={0}
                y={0}
                width={3.5}
                height={NODE_H}
                rx={1.5}
                fill={isSelected ? '#0c66e4' : vis.accent}
              />

              {/* Precision connection ports */}
              {hasIn && (
                <circle
                  cx={0}
                  cy={NODE_H / 2}
                  r={3}
                  fill="#ffffff"
                  stroke={isImpacted ? '#c9372c' : '#97a0af'}
                  strokeWidth={1.4}
                />
              )}
              {hasOut && (
                <circle
                  cx={NODE_W}
                  cy={NODE_H / 2}
                  r={3}
                  fill="#ffffff"
                  stroke={isImpacted ? '#c9372c' : '#97a0af'}
                  strokeWidth={1.4}
                />
              )}

              {/* Top row: Monospace Part ID + Rev */}
              <text
                x={12}
                y={20}
                fontSize="11"
                fontWeight="700"
                fontFamily="'Cascadia Mono', Consolas, monospace"
                fill="#172b4d"
              >
                {displayPart}
              </text>
              {displayRev && (
                <text
                  x={revX}
                  y={20}
                  fontSize="10"
                  fontWeight="500"
                  fontFamily="'Cascadia Mono', Consolas, monospace"
                  fill="#626f86"
                >
                  {displayRev}
                </text>
              )}

              {/* Right status lozenge */}
              <rect
                x={NODE_W - 60}
                y={8}
                width={52}
                height={15}
                rx={3}
                fill={vis.tagBg}
              />
              <text
                x={NODE_W - 34}
                y={18.5}
                textAnchor="middle"
                fontSize="8"
                fontWeight="700"
                letterSpacing="0.04em"
                fill={vis.tagInk}
              >
                {vis.label}
              </text>

              {/* Middle row: Part name */}
              <text
                x={12}
                y={39}
                fontSize="11.5"
                fontWeight="600"
                fill="#172b4d"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
              >
                {nodeName.length > 25 ? `${nodeName.slice(0, 24)}…` : nodeName}
              </text>

              {/* Hairline footer separator */}
              <line x1={12} y1={50} x2={NODE_W - 10} y2={50} stroke="#f1f2f4" strokeWidth="1" />

              {/* Bottom metadata rail */}
              <text
                x={12}
                y={64}
                fontSize="9.8"
                fill="#626f86"
                fontFamily="'Cascadia Mono', Consolas, monospace"
              >
                {issueCount > 0 ? `${issueCount} Jira` : '0 Jira'}
                {staleCount > 0 ? ` · ${staleCount} Spec Drift` : ` · ${batchCode.slice(0, 14)}`}
              </text>
              {staleCount > 0 && (
                <circle cx={NODE_W - 13} cy={60.5} r={3.2} fill="#c9372c" />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
