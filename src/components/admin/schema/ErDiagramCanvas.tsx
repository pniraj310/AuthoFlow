import React, { useMemo, useRef, useState } from 'react';
import {
  SchemaDomain,
  SchemaRelationshipInfo,
  SchemaTableInfo
} from '../../../types';
import { ZoomIn, ZoomOut, Maximize2, KeyRound, Columns3, RotateCcw } from 'lucide-react';

interface ErDiagramCanvasProps {
  tables: SchemaTableInfo[];
  relationships: SchemaRelationshipInfo[];
  selectedTableName: string | null;
  activeDomain: 'ALL' | SchemaDomain;
  searchQuery: string;
  onSelectTable: (tableName: string) => void;
}

interface Point {
  x: number;
  y: number;
}

const NODE_WIDTH = 248;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 24;
const FOOTER_HEIGHT = 10;

// Clean balanced architectural layout for all 13 AuthFlow AI tables
// Center hub: `users`, Left: Auth & Security, Top-Right: RBAC, Bottom: Clinical & Governance
const DEFAULT_POSITIONS: Record<string, Point> = {
  // Identity & RBAC (top center -> right)
  users: { x: 460, y: 270 },
  user_roles: { x: 800, y: 70 },
  roles: { x: 1120, y: 70 },
  role_permissions: { x: 1120, y: 280 },
  permissions: { x: 800, y: 280 },

  // Auth & Security (left column)
  refresh_tokens: { x: 80, y: 40 },
  password_reset_tokens: { x: 80, y: 260 },
  email_verification_tokens: { x: 80, y: 470 },
  otp_challenges: { x: 80, y: 660 },

  // Clinical Core (bottom right)
  authorizations: { x: 800, y: 530 },
  notifications: { x: 1120, y: 530 },

  // Governance (bottom center)
  audit_logs: { x: 460, y: 690 },
  system_settings: { x: 460, y: 40 }
};

const DOMAIN_ACCENT: Record<SchemaDomain, { headerBg: string; headerBorder: string; label: string; line: string }> = {
  'Identity & RBAC': {
    headerBg: 'bg-teal-700',
    headerBorder: 'border-teal-700',
    label: 'text-teal-700',
    line: '#0f766e'
  },
  'Auth & Security': {
    headerBg: 'bg-slate-800',
    headerBorder: 'border-slate-800',
    label: 'text-slate-700',
    line: '#334155'
  },
  'Clinical Core': {
    headerBg: 'bg-sky-700',
    headerBorder: 'border-sky-700',
    label: 'text-sky-700',
    line: '#0369a1'
  },
  Governance: {
    headerBg: 'bg-amber-700',
    headerBorder: 'border-amber-700',
    label: 'text-amber-800',
    line: '#b45309'
  }
};

function getVisibleColumns(table: SchemaTableInfo, keysOnly: boolean) {
  if (!keysOnly) return table.columns;
  const keyCols = table.columns.filter(c => c.isPrimaryKey || c.isForeignKey || c.isUnique);
  return keyCols.length > 0 ? keyCols : table.columns.slice(0, 4);
}

function getNodeHeight(table: SchemaTableInfo, keysOnly: boolean): number {
  const cols = getVisibleColumns(table, keysOnly);
  return HEADER_HEIGHT + cols.length * ROW_HEIGHT + FOOTER_HEIGHT;
}

function buildConnectorPath(
  fromPos: Point,
  fromHeight: number,
  toPos: Point,
  toHeight: number,
  fromColY: number,
  toColY: number,
  pairIndex: number
): { path: string; startX: number; startY: number; endX: number; endY: number; fromSide: 'left' | 'right'; toSide: 'left' | 'right'; midX: number; midY: number } {
  const fromCenterX = fromPos.x + NODE_WIDTH / 2;
  const toCenterX = toPos.x + NODE_WIDTH / 2;
  const offset = (pairIndex - 0.5) * 14;

  let startX: number;
  let endX: number;
  let fromSide: 'left' | 'right';
  let toSide: 'left' | 'right';

  const horizontalGap = Math.abs(toCenterX - fromCenterX);
  if (horizontalGap < NODE_WIDTH * 0.7) {
    // Stacked vertically: connect via right side cleanly
    startX = fromPos.x + NODE_WIDTH;
    endX = toPos.x + NODE_WIDTH;
    fromSide = 'right';
    toSide = 'right';
    const outerX = Math.max(startX, endX) + 38 + Math.abs(offset);
    const sY = Math.min(Math.max(fromPos.y + fromColY, fromPos.y + HEADER_HEIGHT + 8), fromPos.y + fromHeight - 10);
    const eY = Math.min(Math.max(toPos.y + toColY, toPos.y + HEADER_HEIGHT + 8), toPos.y + toHeight - 10);
    const path = `M ${startX} ${sY} C ${outerX} ${sY}, ${outerX} ${eY}, ${endX} ${eY}`;
    return { path, startX, startY: sY, endX, endY: eY, fromSide, toSide, midX: outerX - 10, midY: (sY + eY) / 2 };
  }

  if (toCenterX >= fromCenterX) {
    startX = fromPos.x + NODE_WIDTH;
    endX = toPos.x;
    fromSide = 'right';
    toSide = 'left';
  } else {
    startX = fromPos.x;
    endX = toPos.x + NODE_WIDTH;
    fromSide = 'left';
    toSide = 'right';
  }

  const sY = Math.min(Math.max(fromPos.y + fromColY, fromPos.y + HEADER_HEIGHT + 8), fromPos.y + fromHeight - 10);
  const eY = Math.min(Math.max(toPos.y + toColY, toPos.y + HEADER_HEIGHT + 8), toPos.y + toHeight - 10);
  const span = Math.max(54, Math.min(180, Math.abs(endX - startX) * 0.45));
  const c1x = fromSide === 'right' ? startX + span : startX - span;
  const c2x = toSide === 'left' ? endX - span : endX + span;
  const path = `M ${startX} ${sY} C ${c1x} ${sY + offset * 0.25}, ${c2x} ${eY - offset * 0.25}, ${endX} ${eY}`;

  return { path, startX, startY: sY, endX, endY: eY, fromSide, toSide, midX: (startX + endX) / 2, midY: (sY + eY) / 2 };
}

export const ErDiagramCanvas: React.FC<ErDiagramCanvasProps> = ({
  tables,
  relationships,
  selectedTableName,
  activeDomain,
  searchQuery,
  onSelectTable
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Record<string, Point>>(() => ({ ...DEFAULT_POSITIONS }));
  const [zoom, setZoom] = useState(0.78);
  const [pan, setPan] = useState<Point>({ x: 16, y: 12 });
  const [keysOnly, setKeysOnly] = useState(true);
  const [showLabels, setShowLabels] = useState(false);

  const dragRef = useRef<
    | { type: 'pan'; startClientX: number; startClientY: number; originX: number; originY: number }
    | { type: 'node'; tableName: string; startClientX: number; startClientY: number; originX: number; originY: number; moved: boolean }
    | null
  >(null);

  const tableMap = useMemo(() => new Map(tables.map(t => [t.name, t])), [tables]);

  // Assign fallback grid position for any unexpected future table added to the database
  const getTablePos = (tableName: string, index: number): Point => {
    if (positions[tableName]) return positions[tableName];
    const col = index % 4;
    const row = Math.floor(index / 4);
    return { x: 80 + col * 320, y: 80 + row * 280 };
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchingTableNames = useMemo(() => {
    const matches = new Set<string>();
    for (const t of tables) {
      const domainOk = activeDomain === 'ALL' || t.domain === activeDomain;
      const searchOk =
        !normalizedSearch ||
        t.name.toLowerCase().includes(normalizedSearch) ||
        t.columns.some(c => c.name.toLowerCase().includes(normalizedSearch));
      if (domainOk && searchOk) {
        matches.add(t.name);
      }
    }
    return matches;
  }, [tables, activeDomain, normalizedSearch]);

  const connectedToSelected = useMemo(() => {
    const set = new Set<string>();
    if (!selectedTableName) return set;
    set.add(selectedTableName);
    for (const r of relationships) {
      if (r.fromTable === selectedTableName) set.add(r.toTable);
      if (r.toTable === selectedTableName) set.add(r.fromTable);
    }
    return set;
  }, [selectedTableName, relationships]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-er-node="true"]')) return;
    dragRef.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pan.x,
      originY: pan.y
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleNodePointerDown = (e: React.PointerEvent<HTMLDivElement>, tableName: string, idx: number) => {
    e.stopPropagation();
    const pos = getTablePos(tableName, idx);
    dragRef.current = {
      type: 'node',
      tableName,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (drag.type === 'pan') {
      setPan({ x: drag.originX + dx, y: drag.originY + dy });
    } else {
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      setPositions(prev => ({
        ...prev,
        [drag.tableName]: {
          x: Math.round(drag.originX + dx / zoom),
          y: Math.round(drag.originY + dy / zoom)
        }
      }));
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && drag.type === 'node' && !drag.moved) {
      onSelectTable(drag.tableName);
    }
  };

  const handleFitView = () => {
    setZoom(0.76);
    setPan({ x: 16, y: 12 });
  };

  const handleResetLayout = () => {
    setPositions({ ...DEFAULT_POSITIONS });
    handleFitView();
  };

  // Compute relationship SVG geometry
  const pairCounts = new Map<string, number>();
  const connectors = relationships
    .filter(r => tableMap.has(r.fromTable) && tableMap.has(r.toTable))
    .map(r => {
      const pairKey = [r.fromTable, r.toTable].sort().join('::');
      const pairIdx = pairCounts.get(pairKey) || 0;
      pairCounts.set(pairKey, pairIdx + 1);

      const fromTable = tableMap.get(r.fromTable)!;
      const toTable = tableMap.get(r.toTable)!;
      const fromIdx = tables.findIndex(t => t.name === r.fromTable);
      const toIdx = tables.findIndex(t => t.name === r.toTable);
      const fromPos = getTablePos(r.fromTable, fromIdx);
      const toPos = getTablePos(r.toTable, toIdx);

      const fromCols = getVisibleColumns(fromTable, keysOnly);
      const toCols = getVisibleColumns(toTable, keysOnly);
      const fColIdx = Math.max(0, fromCols.findIndex(c => c.name === r.fromColumn));
      const tColIdx = Math.max(0, toCols.findIndex(c => c.name === r.toColumn));
      const fromColY = HEADER_HEIGHT + fColIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
      const toColY = HEADER_HEIGHT + tColIdx * ROW_HEIGHT + ROW_HEIGHT / 2;

      const geo = buildConnectorPath(
        fromPos,
        getNodeHeight(fromTable, keysOnly),
        toPos,
        getNodeHeight(toTable, keysOnly),
        fromColY,
        toColY,
        pairIdx
      );

      const isSelectedRel =
        selectedTableName !== null && (r.fromTable === selectedTableName || r.toTable === selectedTableName);
      const matchesFilter = matchingTableNames.has(r.fromTable) && matchingTableNames.has(r.toTable);

      return { rel: r, geo, isSelectedRel, matchesFilter };
    });

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
      {/* Diagram Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setKeysOnly(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                keysOnly ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Keys Only</span>
            </button>
            <button
              type="button"
              onClick={() => setKeysOnly(false)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !keysOnly ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>All Columns</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowLabels(prev => !prev)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showLabels
                ? 'bg-teal-50 border-teal-300 text-teal-800'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {showLabels ? 'Hide Relation Labels' : 'Show Relation Labels'}
          </button>

          <span className="hidden xl:inline text-[11px] text-slate-500">
            Drag entities to rearrange · Click any table to inspect
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="w-11 text-center font-mono tabular-nums text-[11px] text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(1.35, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitView}
            title="Reset zoom & pan"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetLayout}
            title="Reset node layout"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Interactive Canvas Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-[560px] lg:h-[640px] w-full overflow-hidden select-none cursor-grab active:cursor-grabbing bg-slate-50"
        style={{
          backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
          backgroundSize: '20px 20px'
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            width: 1500,
            height: 1020,
            position: 'absolute',
            top: 0,
            left: 0
          }}
        >
          {/* Relationship SVG Layer */}
          <svg
            width={1500}
            height={1020}
            className="absolute inset-0 pointer-events-none overflow-visible"
            aria-hidden="true"
          >
            {connectors.map(({ rel, geo, isSelectedRel, matchesFilter }) => {
              const strokeColor = isSelectedRel
                ? '#0d9488'
                : matchesFilter
                  ? '#94a3b8'
                  : '#cbd5e1';
              const opacity = selectedTableName
                ? isSelectedRel
                  ? 1
                  : 0.16
                : matchesFilter
                  ? 0.85
                  : 0.18;

              // Crow's-foot marker direction on the "many" (fromTable) side
              const cfDir = geo.fromSide === 'right' ? 1 : -1;
              // Perpendicular tick mark on the "one" (toTable) side
              const oneDir = geo.toSide === 'left' ? -1 : 1;

              return (
                <g key={rel.id} opacity={opacity} style={{ transition: 'opacity 160ms ease' }}>
                  <path
                    d={geo.path}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSelectedRel ? 2.4 : 1.5}
                    strokeDasharray={rel.enforcement === 'APP_ENFORCED' ? '5 4' : undefined}
                  />
                  {/* Crow's foot on child (N) side */}
                  <path
                    d={`M ${geo.startX + cfDir * 10} ${geo.startY} L ${geo.startX} ${geo.startY - 5} M ${geo.startX + cfDir * 10} ${geo.startY} L ${geo.startX} ${geo.startY + 5}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSelectedRel ? 2 : 1.4}
                  />
                  {/* "One" bar on parent (1) side */}
                  <line
                    x1={geo.endX + oneDir * 8}
                    y1={geo.endY - 5}
                    x2={geo.endX + oneDir * 8}
                    y2={geo.endY + 5}
                    stroke={strokeColor}
                    strokeWidth={isSelectedRel ? 2.2 : 1.6}
                  />
                  {(showLabels || isSelectedRel) && (
                    <g>
                      <rect
                        x={geo.midX - 58}
                        y={geo.midY - 9}
                        width={116}
                        height={18}
                        rx={4}
                        fill="#ffffff"
                        stroke={isSelectedRel ? '#0d9488' : '#cbd5e1'}
                        strokeWidth={1}
                      />
                      <text
                        x={geo.midX}
                        y={geo.midY + 3.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fill={isSelectedRel ? '#0f766e' : '#475569'}
                        fontWeight={isSelectedRel ? 600 : 500}
                      >
                        {rel.fromColumn} → {rel.toColumn}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Entity Node Layer */}
          {tables.map((table, idx) => {
            const pos = getTablePos(table.name, idx);
            const cols = getVisibleColumns(table, keysOnly);
            const accent = DOMAIN_ACCENT[table.domain];
            const isSelected = selectedTableName === table.name;
            const isConnected = selectedTableName ? connectedToSelected.has(table.name) : true;
            const matchesFilter = matchingTableNames.has(table.name);
            const dimmed = (selectedTableName !== null && !isConnected) || !matchesFilter;

            return (
              <div
                key={table.name}
                data-er-node="true"
                role="button"
                tabIndex={0}
                onPointerDown={e => handleNodePointerDown(e, table.name, idx)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTable(table.name);
                  }
                }}
                style={{
                  position: 'absolute',
                  left: pos.x,
                  top: pos.y,
                  width: NODE_WIDTH,
                  opacity: dimmed ? 0.28 : 1,
                  transition: 'opacity 160ms ease'
                }}
                className={`rounded-lg bg-white overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                  isSelected
                    ? 'ring-2 ring-teal-500 border border-teal-500 shadow-lg'
                    : 'border border-slate-300 shadow-sm hover:border-slate-400'
                }`}
              >
                {/* Table Header */}
                <div
                  className={`${accent.headerBg} px-3 flex items-center justify-between gap-2`}
                  style={{ height: HEADER_HEIGHT }}
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[12px] font-bold text-white truncate">
                      {table.name}
                    </div>
                    <div className="text-[10px] text-white/75 truncate leading-tight">
                      {table.domain}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[10px] text-white/90 shrink-0">
                    {table.rowCount} rows
                  </span>
                </div>

                {/* Columns */}
                <div className="divide-y divide-slate-100 py-1">
                  {cols.map(col => (
                    <div
                      key={col.name}
                      className="px-3 flex items-center justify-between gap-2 text-[11px]"
                      style={{ height: ROW_HEIGHT }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-mono text-[9px] font-bold w-6 shrink-0 ${
                            col.isPrimaryKey
                              ? 'text-teal-700'
                              : col.isForeignKey
                                ? 'text-sky-700'
                                : col.isUnique
                                  ? 'text-amber-700'
                                  : 'text-transparent'
                          }`}
                        >
                          {col.isPrimaryKey ? 'PK' : col.isForeignKey ? 'FK*' : col.isUnique ? 'UQ' : ''}
                        </span>
                        <span
                          className={`font-mono truncate ${
                            col.isPrimaryKey ? 'font-semibold text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          {col.name}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0 uppercase">
                        {col.type.split('(')[0].slice(0, 7)}
                      </span>
                    </div>
                  ))}
                  {keysOnly && table.columns.length > cols.length && (
                    <div className="px-3 py-1 text-[10px] text-slate-400 font-mono">
                      +{table.columns.length - cols.length} more columns
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Legend Bar */}
      <div className="px-4 py-2 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-700" />
            Identity &amp; RBAC
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-800" />
            Auth &amp; Security
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-700" />
            Clinical Core
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-700" />
            Governance
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-500">
          <span>PK = Primary Key</span>
          <span>·</span>
          <span>FK* = Logical App-Enforced Reference</span>
          <span>·</span>
          <span>UQ = Unique</span>
          <span>·</span>
          <span>Dashed line = N:1 logical link</span>
        </div>
      </div>
    </div>
  );
};
