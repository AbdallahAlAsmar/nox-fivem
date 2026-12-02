'use client';

import useSWR from 'swr';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Server,
  Activity,
  CheckCircle2,
  AlertCircle,
  Users,
  FileDiff,
  MessageSquare,
  RefreshCw,
  Play,
  Trash2,
  ChevronRight,
  Plus as PlusIcon,
} from 'lucide-react';
import { ORCHESTRATOR_URL } from '@/lib/config';
import { scanResources, restartServer, createServer, deleteServer } from '@/lib/api';
import { authedFetch } from '@/lib/auth-fetch';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@clerk/nextjs';
import { useState } from 'react';
import { ServerCardSkeleton } from '@/components/ui/skeletons';
import { ConfirmDialog, useConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from 'sonner';

// ─── Types ──────────────────────────────────────────────────────────────────────

interface ServerData {
  id: string;
  name: string;
  framework: string;
  status: string;
  lastSeenAt: string | null;
  resourceCount: number;
  hasAgent: boolean;
  playerCount: number;
  maxPlayers: number;
  fps: number;
  serverDir?: string;
}

interface Change {
  id: string;
  file: string;
  diff: string;
  status: string;
  createdAt: string;
  serverId: string;
  serverName?: string;
}

interface ActivityItem {
  id: string;
  type: 'change' | 'chat' | 'scan' | 'restart' | 'ban';
  message: string;
  serverName: string;
  timestamp: number;
}

// ─── Fetchers ───────────────────────────────────────────────────────────────────

const ORCH_URL = ORCHESTRATOR_URL;

async function fetchServers() {
  const res = await authedFetch(`${ORCH_URL}/api/servers`);
  if (!res.ok) throw new Error(`Unable to load servers (HTTP ${res.status}).`);
  return res.json();
}

async function fetchAllChanges(servers: any[]) {
  const results = await Promise.all(
    servers.map(async (s) => {
      try {
        const res = await authedFetch(`${ORCH_URL}/api/servers/${s.id}/changes`);
        if (!res.ok) return [];
        return (await res.json()).map((c: any) => ({ ...c, serverId: s.id, serverName: s.name }));
      } catch { return []; }
    }),
  );
  return results.flat();
}

function timeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ─── Components ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon: Icon, color, sub }: {
  label: string;
  value: string | number;
  icon: any;
  color: string;
  sub?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-4 rounded-[8px] bg-[#121417] border border-[#23262B] transition-colors duration-150"
    >
      <div className="flex items-center justify-between mb-3">
        <Icon className={`w-4 h-4 ${color}`} />
        <span className="font-mono text-xs uppercase tracking-wider text-[#9E988E]">{label}</span>
      </div>
      <div className={`font-mono text-2xl font-medium tabular-nums ${color}`}>{value}</div>
      {sub && (
        <p className="font-sans text-xs mt-1 text-[#9E988E]">{sub}</p>
      )}
    </motion.div>
  );
}

function ActivityItemRow({ item }: { item: ActivityItem }) {
  const iconMap = {
    change: FileDiff,
    chat: MessageSquare,
    scan: RefreshCw,
    restart: Play,
    ban: Users,
  };
  const colorMap: Record<string, string> = {
    change: 'text-[#E83708]',
    chat: 'text-[#B6B0A4]',
    scan: 'text-[#22c55e]',
    restart: 'text-[#f59e0b]',
    ban: 'text-[#ef4444]',
  };
  const Icon = iconMap[item.type] || Activity;
  const color = colorMap[item.type] || 'text-[#9E988E]';

  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-[#23262B] last:border-0">
      <div className={`w-7 h-7 flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="w-3.5 h-3.5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-sans text-xs text-[#F4F1E9] leading-[1.5]">{item.message}</p>
        <p className="font-mono text-xs text-[#9E988E] uppercase tracking-wider mt-0.5">
          {item.serverName} · {timeAgo(item.timestamp)}
        </p>
      </div>
      <ChevronRight className="w-3.5 h-3.5 text-[#9E988E] flex-shrink-0" />
    </div>
  );
}

function ServerCard({
  server,
  pendingChanges,
  onScan,
  onRestart,
  onDelete,
}: {
  server: ServerData;
  pendingChanges: number;
  onScan: (id: string) => void;
  onRestart: (server: ServerData) => void;
  onDelete: (server: ServerData) => void;
}) {
  const [scanning, setScanning] = useState(false);

  const handleScan = async () => {
    setScanning(true);
    try {
      await onScan(server.id);
      toast.success('Scan completed');
    } catch {
      toast.error('Scan failed');
    } finally {
      setScanning(false);
    }
  };

  return (
    <article className="bg-[#121417] border border-[#23262B] hover:border-[#414548] transition-colors duration-100 rounded-[8px]">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full flex-shrink-0 ${
              server.status === 'online' && server.hasAgent
                ? 'bg-[#22c55e]'
                : server.status === 'offline'
                ? 'bg-[#414548]'
                : 'bg-[#f59e0b]'
            }`}
          />
          <div className="min-w-0">
            <Link
              href={`/dashboard/servers/${server.id}`}
              className="font-mono text-sm font-medium text-[#F4F1E9] hover:text-[#E83708] transition-colors truncate block"
            >
              {server.name}
            </Link>
            <p className="font-mono text-xs text-[#9E988E] uppercase mt-0.5">
              {server.framework || 'FiveM'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end flex-shrink-0">
          {server.status === 'online' && server.hasAgent ? (
            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#22c55e]/12 text-[#22c55e]">
              Connected
            </span>
          ) : server.hasAgent || server.status === 'paired' ? (
            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#E83708]/12 text-[#E83708]">
              Agent offline
            </span>
          ) : (
            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#f59e0b]/12 text-[#f59e0b]">
              Setup required
            </span>
          )}
          {pendingChanges > 0 && (
            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#f59e0b]/12 text-[#f59e0b]">
              {pendingChanges} pending
            </span>
          )}
        </div>
      </div>

      {/* Metadata row */}
      <div className="px-5 pb-3">
        <div className="flex items-center gap-3 flex-wrap text-xs font-mono text-[#B6B0A4]">
          <span className="tabular-nums">{server.resourceCount} resources</span>
          {server.playerCount > 0 && (
            <>
              <span className="text-[#414548]">·</span>
              <span className="flex items-center gap-1.5 tabular-nums">
                <span className="inline-flex rounded-full h-1.5 w-1.5 bg-[#22c55e]" aria-hidden="true" />
                {server.playerCount}/{server.maxPlayers} players
              </span>
            </>
          )}
          {server.fps > 0 && (
            <>
              <span className="text-[#414548]">·</span>
              <span className="tabular-nums">{server.fps} FPS</span>
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[#23262B]">
        <Link
          href={`/dashboard/servers/${server.id}`}
          className="font-mono text-xs text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
        >
          {server.status === 'online' && server.hasAgent
            ? server.lastSeenAt
              ? `Last seen ${timeAgo(new Date(server.lastSeenAt).getTime())}`
              : 'Open workspace →'
            : server.hasAgent || server.status === 'paired'
              ? 'Open workspace →'
              : 'Connect desktop app →'}
        </Link>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            title="Scan local FiveM resources and fxmanifest dependencies"
            aria-label={`Scan resources for ${server.name}`}
            className="flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-[4px] font-sans text-xs font-medium text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            Scan
          </button>
          <button
            type="button"
            onClick={() => onRestart(server)}
            title="Restart this FiveM server (asks for confirmation)"
            aria-label={`Restart ${server.name}`}
            className="flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-[4px] font-sans text-xs font-medium text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326] transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            Restart
          </button>
          <span className="mx-1 h-4 w-px bg-[#23262B]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onDelete(server)}
            title="Delete server (requires typing the server name)"
            aria-label={`Delete ${server.name}`}
            className="flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-[4px] font-sans text-xs font-medium text-[#9E988E] hover:text-[#ef4444] hover:bg-[#ef4444]/10 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { data: servers, isLoading, error, mutate } = useSWR('servers', fetchServers, {
    fallbackData: [],
    refreshInterval: 5000,
    refreshWhenHidden: true,
    refreshWhenOffline: true,
  });
  const { data: allChanges } = useSWR(
    servers && servers.length > 0 ? `changes:${servers.map((s: any) => s.id).join(',')}` : null,
    () => fetchAllChanges(servers as any[]),
    { dedupingInterval: 15_000 },
  );

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newServerName, setNewServerName] = useState('');
  const [createdServerName, setCreatedServerName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createdServer, setCreatedServer] = useState<{ id: string; pairingCode: string; pairing: { code: string; expiresAt: Date }; connect?: { serverId: string; agentDeviceId: string; wsUrl: string } } | null>(null);
  const { dialog, confirm, close: closeConfirm } = useConfirmDialog();

  const displayServers = (servers ?? []) as ServerData[];
  const hasError = !!error;

  // Compute stats
  const totalServers = displayServers.length;
  const onlineServers = displayServers.filter((s) => s.status === 'online' && s.hasAgent).length;
  const pendingChanges = allChanges?.filter((c: Change) => c.status === 'pending').length ?? 0;
  const today = new Date().toDateString();
  const changesToday = allChanges?.filter(
    (c: Change) => new Date(c.createdAt).toDateString() === today,
  ).length ?? 0;

  // Build activity feed from changes + server heartbeat events
  const activityItems: ActivityItem[] = [
    ...(allChanges ?? [])
      .filter((c: Change) => c.status === 'pending')
      .slice(0, 5)
      .map((c: Change) => ({
        id: `change_${c.id}`,
        type: 'change' as const,
        message: `AI proposed change to ${c.file}`,
        serverName: c.serverName || 'Unknown',
        timestamp: new Date(c.createdAt).getTime(),
      })),
    ...(allChanges ?? [])
      .filter((c: Change) => c.status === 'applied')
      .slice(0, 3)
      .map((c: Change) => ({
        id: `applied_${c.id}`,
        type: 'change' as const,
        message: `Applied change to ${c.file}`,
        serverName: c.serverName || 'Unknown',
        timestamp: new Date(c.createdAt).getTime(),
      })),
  ]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 8);

  // Add synthetic activity for online servers with no recent changes
  if (activityItems.length < 3) {
    displayServers
      .filter((s) => s.status === 'online' && s.hasAgent)
      .slice(0, 3)
      .forEach((s) => {
        activityItems.push({
          id: `heartbeat_${s.id}`,
          type: 'scan' as const,
          message: `${s.name} heartbeat received`,
          serverName: s.name,
          timestamp: s.lastSeenAt ? new Date(s.lastSeenAt).getTime() : Date.now() - 60000,
        });
      });
  }

  const handleScan = async (serverId: string) => {
    await scanResources(serverId);
    mutate();
  };

  const handleRestart = (server: ServerData) => {
    const playerNote =
      server.playerCount > 0
        ? ` ${server.playerCount} connected player${server.playerCount === 1 ? '' : 's'} will be disconnected.`
        : '';
    confirm({
      title: 'Restart FiveM Server',
      message: `Restart "${server.name}"?${playerNote} This sends a restart command to the desktop agent.`,
      confirmText: 'Restart Server',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await restartServer(server.id);
          toast.success(`Restart command sent to ${server.name}`);
        } catch {
          toast.error('Restart failed');
        }
      },
    });
  };

  const handleCreateServer = async () => {
    if (!newServerName.trim()) {
      setCreateError('Please enter a server name.');
      return;
    }
    setCreateError('');
    setCreating(true);
    try {
      const result = await createServer(newServerName.trim());
      setCreatedServerName(newServerName.trim());
      setCreatedServer(result);
      toast.success(`Server "${newServerName.trim()}" created and ready`);
      setNewServerName('');
      mutate();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to create server. Please try again.';
      setCreateError(msg);
      toast.error('Failed to create server');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteServer = (server: ServerData) => {
    confirm({
      title: 'Delete Server',
      message: `Delete "${server.name}"? This removes the server registration from NOXES and cannot be undone.`,
      confirmText: 'Delete Server',
      cancelText: 'Cancel',
      requireConfirmText: server.name,
      variant: 'danger',
      onConfirm: async () => {
        try {
          // Orchestrator requires the exact server name as confirmation.
          await deleteServer(server.id, server.name);
          toast.success('Server deleted');
          mutate();
          router.refresh();
        } catch (e: any) {
          toast.error(e?.message || 'Failed to delete server');
        }
      },
    });
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0B0C0E] text-[#F4F1E9]">
      {/* Create server modal / pairing result */}
      <AnimatePresence>
        {showCreateModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { setShowCreateModal(false); setCreatedServer(null); }}
              className="fixed inset-0 bg-[#0B0C0E]/80 z-40"
            />
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              role="dialog"
              aria-modal="true"
              aria-label={createdServer ? 'Server created' : 'New Server'}
              className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm z-50"
            >
              <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5 max-h-[90dvh] overflow-y-auto">
                {createdServer ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-[6px] bg-[#22c55e]/12 border border-[#22c55e]/30 flex items-center justify-center">
                        <CheckCircle2 className="w-5 h-5 text-[#22c55e]" />
                      </div>
                      <div>
                        <h3 className="font-mono text-sm text-[#F4F1E9]">Server created</h3>
                        <p className="font-sans text-xs text-[#9E988E] mt-0.5">Now connect it in 2 steps</p>
                      </div>
                    </div>

                    <ol className="space-y-3 font-sans text-xs text-[#B6B0A4] leading-[1.6] list-none">
                      <li className="flex gap-2.5">
                        <span className="font-mono text-xs text-[#E83708] flex-shrink-0">1.</span>
                        <span>
                          Download and install the{' '}
                          <a href="/dist/NOXES-Setup.exe" className="text-[#E83708] hover:text-[#F4F1E9] underline">NOXES desktop app</a>{' '}
                          on the PC running your FiveM server.
                        </span>
                      </li>
                      <li className="flex gap-2.5">
                        <span className="font-mono text-xs text-[#E83708] flex-shrink-0">2.</span>
                        <span>Open the app, <strong className="text-[#F4F1E9]">sign in with the same account</strong>, pick &ldquo;{createdServerName}&rdquo; and choose your server directory — it connects automatically.</span>
                      </li>
                    </ol>

                    <button
                      type="button"
                      onClick={() => { setShowCreateModal(false); setCreatedServer(null); }}
                      className="w-full py-2.5 rounded-[6px] bg-[#E83708] hover:bg-[#d43106] text-[#0B0C0E] font-semibold font-sans text-xs transition-colors"
                    >
                      Got it
                    </button>
                    <Link
                      href="/dashboard/docs"
                      onClick={() => { setShowCreateModal(false); setCreatedServer(null); }}
                      className="block text-center font-sans text-xs text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
                    >
                      Read setup &amp; troubleshooting guide →
                    </Link>
                  </div>
                ) : (
                  <>
                    <h3 className="font-sans text-sm font-semibold text-[#F4F1E9] mb-4">New Server</h3>
                    <label htmlFor="new-server-name" className="sr-only">Server name</label>
                    <input
                      id="new-server-name"
                      type="text"
                      maxLength={80}
                      value={newServerName}
                      onChange={(e) => {
                        setNewServerName(e.target.value);
                        if (createError) setCreateError('');
                      }}
                      placeholder="Server name..."
                      className="w-full px-3 py-2.5 rounded-[6px] border border-[#414548] bg-[#181A1D] text-[#F4F1E9] font-sans text-sm placeholder:text-[#9E988E] focus:outline-none focus:border-[#E83708] mb-3"
                      onKeyDown={(e) => e.key === 'Enter' && handleCreateServer()}
                    />
                    {createError && (
                      <p role="alert" className="mb-3 font-sans text-xs text-[#E83708]">
                        {createError}
                      </p>
                    )}
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => { setShowCreateModal(false); setCreatedServer(null); setCreateError(''); }}
                        className="px-3 py-2 rounded-[6px] font-sans text-xs font-medium text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateServer}
                        disabled={creating || !newServerName.trim()}
                        className="px-4 py-2 rounded-[6px] bg-[#E83708] hover:bg-[#d43106] disabled:opacity-50 text-[#0B0C0E] font-semibold font-sans text-xs transition-colors"
                      >
                        {creating ? 'Creating...' : 'Create'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Confirm dialog */}
      {dialog && (
        <ConfirmDialog
          isOpen={!!dialog}
          title={dialog.title}
          message={dialog.message}
          confirmText={dialog.confirmText}
          cancelText={dialog.cancelText}
          requireConfirmText={dialog.requireConfirmText}
          variant={dialog.variant}
          onConfirm={dialog.onConfirm}
          onCancel={closeConfirm}
        />
      )}

      {/* Top bar */}
      <header className="h-14 border-b border-[#23262B] bg-[#121417] flex items-center px-6 flex-shrink-0">
        <div className="flex items-center gap-3 font-mono text-xs uppercase tracking-wider text-[#9E988E]">
          <span className="text-[#F4F1E9] font-medium">Servers</span>
          <span className="text-[#414548]">/</span>
          <span>
            {isLoading
              ? 'loading...'
              : `${displayServers.length} server${displayServers.length !== 1 ? 's' : ''}`}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={openCommandPalette}
            title="Open command palette (⌘K)"
            aria-label="Open command palette"
            className="hidden sm:inline-flex items-center px-2.5 py-1.5 text-xs font-mono text-[#9E988E] bg-[#181A1D] border border-[#23262B] hover:border-[#414548] hover:text-[#F4F1E9] rounded-[6px] transition-colors"
          >
            ⌘K
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#E83708] text-[#0B0C0E] font-semibold font-sans text-xs hover:bg-[#d43106] transition-colors"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Server</span>
          </button>
        </div>
      </header>

      <div className="p-6 space-y-6" data-tour="server-cards">
        {/* ─── Stats Row ──────────────────────────────────────────────── */}
        {totalServers > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Servers"
              value={totalServers}
              icon={Server}
              color="text-[#F4F1E9]"
              sub={`${onlineServers} online`}
            />
            <StatCard
              label="Online"
              value={onlineServers}
              icon={Activity}
              color="text-[#22c55e]"
              sub={`of ${totalServers} configured`}
            />
            <StatCard
              label="Changes Today"
              value={changesToday}
              icon={MessageSquare}
              color="text-[#E83708]"
              sub="today"
            />
            <StatCard
              label="Pending Changes"
              value={pendingChanges}
              icon={FileDiff}
              color={pendingChanges > 0 ? 'text-[#f59e0b]' : 'text-[#9E988E]'}
              sub={pendingChanges > 0 ? 'awaiting review' : 'all applied'}
            />
          </div>
        )}

        {/* ─── Activity Feed ──────────────────────────────────────────── */}
        {activityItems.length > 0 && (
          <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-4">
            <h3 className="font-mono text-xs uppercase tracking-wider mb-3 text-[#9E988E]">Recent Activity</h3>
            <div className="space-y-0.5">
              {activityItems.map((item) => (
                <ActivityItemRow key={item.id} item={item} />
              ))}
            </div>
          </div>
        )}

        {/* ─── Server Grid ────────────────────────────────────────────── */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-mono text-xs uppercase tracking-wider text-[#9E988E]">Your Servers</h2>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <ServerCardSkeleton key={i} />
              ))}
            </div>
          ) : hasError ? (
            <div className="text-center py-16 bg-[#121417] border border-[#23262B] rounded-[8px]">
              <AlertCircle className="w-10 h-10 mx-auto mb-4 text-[#9E988E]" />
              <h3 className="font-sans text-sm font-semibold mb-2 text-[#F4F1E9]">Failed to load servers</h3>
              <p className="font-sans text-xs mb-4 text-[#9E988E]">
                {error instanceof Error ? error.message : 'Check your connection and try again.'}
              </p>
              <button
                type="button"
                onClick={() => mutate()}
                className="flex items-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#E83708] text-[#0B0C0E] font-semibold font-sans text-xs hover:bg-[#d43106] transition-colors mx-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : displayServers.length === 0 ? (
            <div className="text-center py-16 bg-[#121417] border border-[#23262B] rounded-[8px]">
              <Server className="w-12 h-12 mx-auto mb-4 text-[#9E988E]" />
              <h3 className="font-sans text-sm font-semibold mb-2 text-[#F4F1E9]">No servers yet</h3>
              <p className="font-sans text-xs mb-4 max-w-sm mx-auto text-[#9E988E]">
                Create your first server to pair the NOXES desktop app and track FiveM resource changes with Git checkpoints.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#E83708] text-[#0B0C0E] font-semibold font-sans text-xs hover:bg-[#d43106] transition-colors"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  Create Server
                </button>
                <Link
                  href="/dashboard/docs"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-[6px] border border-[#23262B] bg-[#181A1D] text-[#B6B0A4] hover:border-[#414548] hover:text-[#F4F1E9] font-sans text-xs font-medium transition-colors"
                >
                  Read setup docs
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {displayServers.map((server) => (
                <ServerCard
                  key={server.id}
                  server={server}
                  pendingChanges={allChanges?.filter((c: Change) => c.serverId === server.id && c.status === 'pending').length ?? 0}
                  onScan={handleScan}
                  onRestart={handleRestart}
                  onDelete={handleDeleteServer}
                />
              ))}
              {/* Create card */}
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="flex flex-col items-center justify-center min-h-[180px] bg-[#121417] border border-dashed border-[#414548] hover:border-[#E83708]/50 hover:bg-[#181A1D] transition-colors duration-100 rounded-[8px]"
              >
                <div className="w-10 h-10 rounded-[6px] flex items-center justify-center mb-3 bg-[#E83708]/12">
                  <PlusIcon className="w-5 h-5 text-[#E83708]" />
                </div>
                <span className="font-mono text-xs uppercase tracking-wider text-[#B6B0A4]">Add Server</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}