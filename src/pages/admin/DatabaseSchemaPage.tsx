import React, { useEffect, useMemo, useState } from 'react';
import { AuthService } from '../../services/authService';
import {
  DatabaseSchemaSnapshot,
  SchemaDomain,
  SchemaTableInfo
} from '../../types';
import { ErDiagramCanvas } from '../../components/admin/schema/ErDiagramCanvas';
import { SchemaVivaGuide } from '../../components/admin/schema/SchemaVivaGuide';
import {
  Database,
  RefreshCw,
  Download,
  Search,
  Copy,
  Check,
  AlertCircle,
  ArrowRight,
  ChevronDown
} from 'lucide-react';

type InspectorTab = 'erd' | 'tables' | 'relationships' | 'viva';

const DOMAIN_OPTIONS: Array<'ALL' | SchemaDomain> = [
  'ALL',
  'Identity & RBAC',
  'Auth & Security',
  'Clinical Core',
  'Governance'
];

export const DatabaseSchemaPage: React.FC = () => {
  const [snapshot, setSnapshot] = useState<DatabaseSchemaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('erd');
  const [activeDomain, setActiveDomain] = useState<'ALL' | SchemaDomain>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTableName, setSelectedTableName] = useState<string | null>('users');
  const [expandedTable, setExpandedTable] = useState<string | null>('users');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadSchema = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await AuthService.fetchDatabaseSchema();
      setSnapshot(data);
      setSelectedTableName(prev =>
        prev && data.tables.some(t => t.name === prev) ? prev : data.tables[0]?.name || null
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to inspect the live database schema.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSchema();
  }, []);

  const totalRows = useMemo(
    () => (snapshot ? snapshot.tables.reduce((sum, t) => sum + t.rowCount, 0) : 0),
    [snapshot]
  );

  const filteredTables = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return snapshot.tables.filter(t => {
      const domainOk = activeDomain === 'ALL' || t.domain === activeDomain;
      const searchOk =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.columns.some(c => c.name.toLowerCase().includes(q) || c.note.toLowerCase().includes(q));
      return domainOk && searchOk;
    });
  }, [snapshot, activeDomain, searchQuery]);

  const filteredRelationships = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    const tableDomainMap = new Map(snapshot.tables.map(t => [t.name, t.domain]));
    return snapshot.relationships.filter(r => {
      const domainOk =
        activeDomain === 'ALL' ||
        tableDomainMap.get(r.fromTable) === activeDomain ||
        tableDomainMap.get(r.toTable) === activeDomain;
      const searchOk =
        !q ||
        r.fromTable.toLowerCase().includes(q) ||
        r.toTable.toLowerCase().includes(q) ||
        r.fromColumn.toLowerCase().includes(q) ||
        r.toColumn.toLowerCase().includes(q) ||
        r.usage.toLowerCase().includes(q);
      return domainOk && searchOk;
    });
  }, [snapshot, activeDomain, searchQuery]);

  const selectedTable: SchemaTableInfo | null = useMemo(() => {
    if (!snapshot || !selectedTableName) return null;
    return snapshot.tables.find(t => t.name === selectedTableName) || null;
  }, [snapshot, selectedTableName]);

  const selectedTableLinks = useMemo(() => {
    if (!snapshot || !selectedTableName) return { outgoing: [], incoming: [] };
    return {
      outgoing: snapshot.relationships.filter(r => r.fromTable === selectedTableName),
      incoming: snapshot.relationships.filter(r => r.toTable === selectedTableName)
    };
  }, [snapshot, selectedTableName]);

  const handleCopySql = async (key: string, sql: string) => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failures in restricted browser contexts
    }
  };

  const handleExportDdl = () => {
    if (!snapshot) return;
    const header = [
      `-- AuthFlow AI Database Schema Export`,
      `-- Engine: ${snapshot.engine.toUpperCase()} (${snapshot.databaseLabel})`,
      `-- Exported: ${new Date().toISOString()}`,
      `-- Tables: ${snapshot.tables.length} | Logical Relationships: ${snapshot.relationships.length}`,
      ''
    ].join('\n');

    const body = snapshot.tables
      .map(t => {
        const idxSql = t.indexes
          .filter(i => i.sql)
          .map(i => `${i.sql};`)
          .join('\n');
        return `-- [${t.domain}] ${t.name} (${t.rowCount} rows)\n${t.ddl}${idxSql ? `\n${idxSql}` : ''}`;
      })
      .join('\n\n');

    const blob = new Blob([`${header}${body}\n`], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `authflow-schema-${snapshot.engine}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-teal-700 shrink-0" />
            <h1 className="text-lg font-bold text-slate-900 truncate">
              Database Schema &amp; ER Diagram
            </h1>
          </div>
          {snapshot ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
              <span className="font-mono font-medium text-slate-800">
                {snapshot.engine === 'sqlite'
                  ? `SQLite${snapshot.journalMode ? ` (${snapshot.journalMode})` : ''}`
                  : 'PostgreSQL'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{snapshot.databaseLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{snapshot.tables.length} tables</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{snapshot.relationships.length} relationships</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{totalRows} rows</span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Live schema introspection, entity relationships, and SQL definitions for viva preparation.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadSchema(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Live</span>
          </button>
          <button
            type="button"
            onClick={handleExportDdl}
            disabled={!snapshot}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export DDL</span>
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSchema()}
            className="px-3 py-1 rounded-md bg-white border border-rose-200 text-rose-700 font-medium hover:bg-rose-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !snapshot && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 space-y-4">
          <div className="h-5 w-56 bg-slate-200/80 rounded animate-pulse" />
          <div className="h-[440px] w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      )}

      {snapshot && (
        <>
          {/* View Tabs + Filter Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit max-w-full overflow-x-auto">
              {(
                [
                  { id: 'erd', label: 'ER Diagram' },
                  { id: 'tables', label: `Schema Tables (${snapshot.tables.length})` },
                  { id: 'relationships', label: `Relationships (${snapshot.relationships.length})` },
                  { id: 'viva', label: 'Viva Q&A' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab !== 'viva' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Filter tables or columns..."
                    className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 w-56"
                  />
                </div>
                <select
                  aria-label="Filter by schema domain"
                  value={activeDomain}
                  onChange={e => setActiveDomain(e.target.value as 'ALL' | SchemaDomain)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                >
                  {DOMAIN_OPTIONS.map(d => (
                    <option key={d} value={d}>
                      {d === 'ALL' ? 'All Domains' : d}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Integrity Fact Strip (concise & accurate for viva) */}
          {activeTab !== 'viva' && (
            <div className="px-4 py-2.5 rounded-lg bg-slate-100/90 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                {snapshot.engine === 'sqlite' ? (
                  <>
                    <span className="font-semibold text-slate-900">Constraint note:</span>{' '}
                    <span className="font-mono">PRAGMA foreign_keys</span> is{' '}
                    <span className="font-mono font-semibold text-teal-800">
                      {snapshot.foreignKeysPragmaEnabled ? 'ON' : 'OFF'}
                    </span>
                    , with{' '}
                    <span className="font-mono tabular-nums font-semibold">
                      {snapshot.declaredSqlForeignKeyCount}
                    </span>{' '}
                    explicit SQL <span className="font-mono">REFERENCES</span> constraints declared — all{' '}
                    <span className="font-mono tabular-nums">{snapshot.relationships.length}</span> links are currently enforced in application logic (<span className="font-mono">server.ts</span>).
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-900">Constraint note:</span>{' '}
                    <span className="font-mono tabular-nums font-semibold">
                      {snapshot.declaredSqlForeignKeyCount}
                    </span>{' '}
                    explicit SQL foreign keys detected in PostgreSQL <span className="font-mono">information_schema</span>.
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('viva')}
                className="text-teal-700 hover:text-teal-800 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read Viva Q&amp;A →
              </button>
            </div>
          )}

          {/* TAB 1: Interactive ER Diagram + Side Inspector */}
          {activeTab === 'erd' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-8 min-w-0">
                <ErDiagramCanvas
                  tables={snapshot.tables}
                  relationships={snapshot.relationships}
                  selectedTableName={selectedTableName}
                  activeDomain={activeDomain}
                  searchQuery={searchQuery}
                  onSelectTable={name => setSelectedTableName(name)}
                />
              </div>

              {/* Selected Table Inspector */}
              <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden xl:sticky xl:top-4">
                {selectedTable ? (
                  <div className="divide-y divide-slate-200">
                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-mono text-sm font-bold text-slate-900 truncate">
                          {selectedTable.name}
                        </h2>
                        <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                          {selectedTable.rowCount} rows
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {selectedTable.domain} · {selectedTable.columns.length} columns ·{' '}
                        {selectedTable.indexes.length} indexes · PK ({selectedTable.primaryKeys.join(', ')})
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed pt-1">
                        {selectedTable.summary}
                      </p>
                    </div>

                    {/* Columns */}
                    <div className="p-4 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900">Columns</h3>
                      <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {selectedTable.columns.map(col => (
                          <div key={col.name} className="px-3 py-2 text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-900 truncate">
                                {col.name}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {col.type}
                                {col.notNull ? ' · NOT NULL' : ''}
                                {col.isPrimaryKey ? ' · PK' : col.isForeignKey ? ' · FK*' : ''}
                              </span>
                            </div>
                            {col.references && (
                              <button
                                type="button"
                                onClick={() => setSelectedTableName(col.references!.table)}
                                className="inline-flex items-center gap-1 font-mono text-[10px] text-sky-700 hover:underline cursor-pointer"
                              >
                                <ArrowRight className="w-2.5 h-2.5" />
                                <span>
                                  {col.references.table}.{col.references.column}
                                </span>
                              </button>
                            )}
                            {col.note && (
                              <div className="text-[10.5px] text-slate-500 leading-snug">
                                {col.note}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Connections */}
                    {(selectedTableLinks.outgoing.length > 0 || selectedTableLinks.incoming.length > 0) && (
                      <div className="p-4 space-y-2">
                        <h3 className="text-xs font-semibold text-slate-900">
                          Connected Entities ({selectedTableLinks.outgoing.length + selectedTableLinks.incoming.length})
                        </h3>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {selectedTableLinks.outgoing.map(rel => (
                            <button
                              key={rel.id}
                              type="button"
                              onClick={() => setSelectedTableName(rel.toTable)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-teal-300 hover:bg-teal-50/40 text-left flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                            >
                              <span className="font-mono text-slate-700 truncate">
                                {rel.fromColumn} → <span className="font-semibold text-teal-800">{rel.toTable}</span>.{rel.toColumn}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {rel.cardinality}
                              </span>
                            </button>
                          ))}
                          {selectedTableLinks.incoming.map(rel => (
                            <button
                              key={rel.id}
                              type="button"
                              onClick={() => setSelectedTableName(rel.fromTable)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 text-left flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                            >
                              <span className="font-mono text-slate-700 truncate">
                                <span className="font-semibold text-sky-800">{rel.fromTable}</span>.{rel.fromColumn} → {rel.toColumn}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                1:N
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* DDL Snippet */}
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-900">Live CREATE TABLE DDL</h3>
                        <button
                          type="button"
                          onClick={() => void handleCopySql(selectedTable.name, selectedTable.ddl)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                        >
                          {copiedKey === selectedTable.name ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy SQL</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[10.5px] leading-relaxed font-mono overflow-x-auto max-h-48">
                        <code>{selectedTable.ddl}</code>
                      </pre>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Click any entity on the diagram to inspect its columns, indexes, relationships, and SQL definition.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Schema Tables Dictionary */}
          {activeTab === 'tables' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {filteredTables.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No tables match your current filter. Try clearing the search box.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredTables.map(table => {
                    const isOpen = expandedTable === table.name;
                    return (
                      <div key={table.name}>
                        <button
                          type="button"
                          onClick={() => setExpandedTable(isOpen ? null : table.name)}
                          className="w-full px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-sm font-bold text-slate-900">
                                {table.name}
                              </span>
                              <span className="text-[11px] text-slate-500">{table.domain}</span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 truncate max-w-2xl">
                              {table.summary}
                            </p>
                          </div>
                          <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums text-xs text-slate-600">
                            <span>{table.columns.length} cols</span>
                            <span>{table.indexes.length} idx</span>
                            <span className="font-semibold text-slate-900 w-16 text-right">
                              {table.rowCount} rows
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform ${
                                isOpen ? 'rotate-180 text-teal-700' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-5 pb-5 pt-2 bg-slate-50/60 space-y-4 border-t border-slate-100">
                            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                  <tr>
                                    <th className="px-3 py-2 font-semibold">Column</th>
                                    <th className="px-3 py-2 font-semibold">Type</th>
                                    <th className="px-3 py-2 font-semibold">Constraints</th>
                                    <th className="px-3 py-2 font-semibold">Default</th>
                                    <th className="px-3 py-2 font-semibold">Purpose / Reference</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {table.columns.map(col => (
                                    <tr key={col.name} className="hover:bg-slate-50/70">
                                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                        {col.name}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                                        {col.type}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                        {[
                                          col.isPrimaryKey ? 'PK' : '',
                                          col.isUnique && !col.isPrimaryKey ? 'UNIQUE' : '',
                                          col.notNull ? 'NOT NULL' : 'NULLABLE',
                                          col.isForeignKey ? 'FK*' : ''
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                                        {col.defaultValue ?? '—'}
                                      </td>
                                      <td className="px-3 py-2 text-slate-600">
                                        {col.references && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedTableName(col.references!.table);
                                              setActiveTab('erd');
                                            }}
                                            className="font-mono text-sky-700 hover:underline mr-2 cursor-pointer"
                                          >
                                            → {col.references.table}.{col.references.column}
                                          </button>
                                        )}
                                        <span>{col.note || ''}</span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            {table.indexes.length > 0 && (
                              <div className="space-y-1.5">
                                <h4 className="text-xs font-semibold text-slate-800">Indexes</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {table.indexes.map(idx => (
                                    <div
                                      key={idx.name}
                                      className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-[11px]"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono font-semibold text-slate-900 truncate">
                                          {idx.name}
                                        </span>
                                        <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                          {idx.unique ? 'UNIQUE' : 'INDEX'}
                                          {idx.partial ? ' · PARTIAL' : ''}
                                        </span>
                                      </div>
                                      {idx.columns.length > 0 && (
                                        <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                                          ({idx.columns.join(', ')})
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTableName(table.name);
                                  setActiveTab('erd');
                                }}
                                className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                              >
                                View in ER Diagram →
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopySql(`tbl-${table.name}`, table.ddl)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                {copiedKey === `tbl-${table.name}` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Copied DDL</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy CREATE TABLE</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Relationships Matrix */}
          {activeTab === 'relationships' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {filteredRelationships.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No relationships match your current filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Child (From)</th>
                        <th className="px-4 py-3 font-semibold">Parent (To)</th>
                        <th className="px-4 py-3 font-semibold">Cardinality</th>
                        <th className="px-4 py-3 font-semibold">Enforcement</th>
                        <th className="px-4 py-3 font-semibold">Backend Usage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRelationships.map(rel => (
                        <tr key={rel.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTableName(rel.fromTable);
                                setActiveTab('erd');
                              }}
                              className="text-sky-700 hover:underline font-semibold cursor-pointer"
                            >
                              {rel.fromTable}
                            </button>
                            <span className="text-slate-500">.{rel.fromColumn}</span>
                          </td>
                          <td className="px-4 py-3 font-mono whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTableName(rel.toTable);
                                setActiveTab('erd');
                              }}
                              className="text-teal-700 hover:underline font-semibold cursor-pointer"
                            >
                              {rel.toTable}
                            </button>
                            <span className="text-slate-500">.{rel.toColumn}</span>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {rel.cardinality}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-medium ${
                                rel.enforcement === 'SQL_FK' ? 'text-emerald-700' : 'text-amber-800'
                              }`}
                            >
                              {rel.enforcement === 'SQL_FK' ? 'SQL Foreign Key' : 'App-enforced'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-md">{rel.usage}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Viva Q&A Guide */}
          {activeTab === 'viva' && <SchemaVivaGuide />}
        </>
      )}
    </div>
  );
};
