import React, { useMemo } from 'react';

const TIER_COLUMNS = [
  { key: 'leaf', title: 'Components & Firmware', categories: ['component', 'firmware'], x: 24 },
  { key: 'subassembly', title: 'Sub-Assemblies', categories: ['subassembly'], x: 280 },
  { key: 'system', title: 'Vehicle Systems', categories: ['system'], x: 536 },
  { key: 'lot', title: 'Production Lots', categories: ['lot'], x: 792 },
];

const NODE_W = 204;
const NODE_H = 74;
const ROW_GAP = 18;
const TOP_OFFSET = 46;

function statusColors(status, isOrigin, isImpacted) {
  if (isOrigin || status === 'fault_active') {
    return { stroke: '#c9372c', bg: '#fff5f4', badge: '#c9372c', label: 'FAULT / ORIGIN' };
  }
  if (status === 'containment_hold') {
    return { stroke: '#de350b', bg: '#ffeceb', badge: '#de350b', label: 'HOLD' };
  }
  if (status === 'under_eco' || isImpacted) {
    return { stroke: '#e56910', bg: '#fff8eb', badge: '#a54800', label: isImpacted ? 'IMPACTED' : 'ECO' };
  }
  return { stroke: '#94a3b8', bg: '#ffffff', badge: '#1f845a', label: 'NOMINAL' };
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

    const width = 1020;
    const height = Math.max(360, TOP_OFFSET + maxRows * (NODE_H + ROW_GAP) + 22);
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

  const invalidatedSpecByNode = useMemo(() => {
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
    <div className="tt-svg-wrap">
      <svg
        width="100%"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{ minWidth: 880, display: 'block' }}
        role="img"
        aria-label="Interactive Hardware BOM Blast-Radius Graph"
      >
        <defs>
          <marker
            id="arrow-neutral"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
          </marker>
          <marker
            id="arrow-impact"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#c9372c" />
          </marker>
        </defs>

        {/* Column Tier Headers */}
        {TIER_COLUMNS.map((col) => (
          <g key={col.key}>
            <rect
              x={col.x}
              y={10}
              width={NODE_W}
              height={24}
              rx={5}
              fill="#e2e8f0"
            />
            <text
              x={col.x + NODE_W / 2}
              y={26}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="#334155"
            >
              {col.title.toUpperCase()}
            </text>
          </g>
        ))}

        {/* Directed Edges */}
        {(bom?.edges || []).map((edge) => {
          const fromPos = layout.positions.get(edge.from);
          const toPos = layout.positions.get(edge.to);
          if (!fromPos || !toPos) return null;

          const x1 = fromPos.x + NODE_W;
          const y1 = fromPos.y + NODE_H / 2;
          const x2 = toPos.x;
          const y2 = toPos.y + NODE_H / 2;
          const dx = Math.max(40, (x2 - x1) * 0.5);
          const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

          const isImpacted = impactedEdges.has(`${edge.from}->${edge.to}`);
          return (
            <path
              key={`${edge.from}->${edge.to}`}
              d={d}
              fill="none"
              stroke={isImpacted ? '#c9372c' : '#cbd5e1'}
              strokeWidth={isImpacted ? 2.6 : 1.5}
              className={isImpacted ? 'tt-edge-impacted' : ''}
              markerEnd={isImpacted ? 'url(#arrow-impact)' : 'url(#arrow-neutral)'}
              opacity={impactedSet.size > 0 && !isImpacted ? 0.45 : 1}
            />
          );
        })}

        {/* BOM Nodes */}
        {Array.from(layout.positions.values()).map(({ x, y, node }) => {
          const isOrigin = originSet.has(node.id);
          const isImpacted = impactedSet.has(node.id);
          const isSelected = selectedNodeId === node.id;
          const colors = statusColors(node.status, isOrigin, isImpacted);
          const issueCount = issueCountByNode.get(node.id) || 0;
          const staleSpecCount = invalidatedSpecByNode.get(node.id) || 0;
          const dimmed = impactedSet.size > 0 && !isImpacted && !isSelected;

          return (
            <g
              key={node.id}
              transform={`translate(${x}, ${y})`}
              style={{ cursor: 'pointer', opacity: dimmed ? 0.52 : 1 }}
              onClick={() => onSelectNode(node.id)}
            >
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={8}
                fill={colors.bg}
                stroke={isSelected ? '#0c66e4' : colors.stroke}
                strokeWidth={isSelected ? 3 : isOrigin || isImpacted ? 2 : 1.2}
              />
              {/* Left accent strip */}
              <rect
                x={0}
                y={0}
                width={5}
                height={NODE_H}
                rx={2}
                fill={isSelected ? '#0c66e4' : colors.badge}
              />
              {/* Part number + Revision (compact so it never collides with badge) */}
              <text
                x={12}
                y={19}
                fontSize="11"
                fontWeight="800"
                fontFamily="monospace"
                fill="#0f172a"
              >
                {`${node.partNumber} · ${node.revision.replace(/^Build-/i, 'B')}`.slice(0, 17)}
              </text>
              {/* Status badge */}
              <rect
                x={NODE_W - 66}
                y={7}
                width={58}
                height={15}
                rx={7}
                fill={colors.badge}
              />
              <text
                x={NODE_W - 37}
                y={17.5}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="700"
                fill="#ffffff"
              >
                {isOrigin ? 'ORIGIN' : colors.label.slice(0, 8)}
              </text>
              {/* Name */}
              <text x={12} y={38} fontSize="11.5" fontWeight="600" fill="#1e293b">
                {node.name.length > 26 ? `${node.name.slice(0, 25)}…` : node.name}
              </text>
              {/* Metadata Footer */}
              <text x={12} y={58} fontSize="10" fill="#475569">
                {issueCount > 0 ? `${issueCount} Jira` : '0 Jira'}
                {staleSpecCount > 0 ? ` · ⚠ ${staleSpecCount} Stale Spec` : ` · ${node.batchCode}`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
