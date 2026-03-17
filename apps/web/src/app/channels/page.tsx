'use client';

import Sidebar from '@/components/layout/Sidebar';
import { Globe, Plus, RefreshCw, AlertTriangle, CheckCircle2, Clock, Unlink } from 'lucide-react';

const channels = [
  {
    id: 'bdc',
    name: 'Booking.com',
    code: 'BOOKING_COM',
    color: '#003580',
    status: 'active',
    health: 'warning',
    lastSync: '2 min ago',
    pendingAck: 2,
    failedJobs: 0,
    mappingStatus: 'complete',
    ariStatus: 'synced',
  },
  {
    id: 'exp',
    name: 'Expedia',
    code: 'EXPEDIA',
    color: '#f7b025',
    status: 'active',
    health: 'error',
    lastSync: '45 min ago',
    pendingAck: 0,
    failedJobs: 3,
    mappingStatus: 'complete',
    ariStatus: 'stale',
  },
  {
    id: 'agoda',
    name: 'Agoda',
    code: 'AGODA',
    color: '#e8002d',
    status: 'active',
    health: 'healthy',
    lastSync: '1 min ago',
    pendingAck: 0,
    failedJobs: 0,
    mappingStatus: 'complete',
    ariStatus: 'synced',
  },
  {
    id: 'airbnb',
    name: 'Airbnb',
    code: 'AIRBNB',
    color: '#ff5a5f',
    status: 'inactive',
    health: 'inactive',
    lastSync: 'Never',
    pendingAck: 0,
    failedJobs: 0,
    mappingStatus: 'incomplete',
    ariStatus: 'not_connected',
  },
];

const recentErrors = [
  { id: 1, channel: 'Expedia', type: 'PUSH_ARI_FAILED', message: 'HTTP 429 Too Many Requests', attempts: 3, nextRetry: '5 min', severity: 'error' },
  { id: 2, channel: 'Expedia', type: 'PUSH_RATES_FAILED', message: 'Room type mapping not found for ext ID EXP-RT-004', attempts: 1, nextRetry: '10 min', severity: 'error' },
  { id: 3, channel: 'Booking.com', type: 'ACK_PENDING', message: '2 reservations pending acknowledgement', attempts: 0, nextRetry: 'Now', severity: 'warning' },
];

export default function ChannelsPage() {
  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content animate-fade-in">
        <div className="page-header">
          <div>
            <h1 className="page-title">Channel Manager</h1>
            <p className="page-subtitle">ARI distribution · Booking ingestion · Reconciliation</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-secondary">
              <RefreshCw size={14} />
              Reconcile All
            </button>
            <button className="btn btn-accent">
              <Plus size={14} />
              Connect Channel
            </button>
          </div>
        </div>

        {/* Channel Cards */}
        <div className="grid grid-2 mb-6">
          {channels.map((ch) => (
            <div key={ch.id} className="card" style={{
              borderColor: ch.health === 'error' ? 'rgba(239,68,68,0.25)' :
                ch.health === 'warning' ? 'rgba(245,158,11,0.25)' : 'var(--color-border)',
            }}>
              <div className="flex items-center gap-4 mb-4">
                {/* Logo placeholder */}
                <div className="channel-logo" style={{ background: ch.color + '1a', border: `1px solid ${ch.color}44` }}>
                  <span style={{ color: ch.color, fontSize: '0.65rem', fontWeight: 800 }}>
                    {ch.code.split('_')[0].slice(0, 3)}
                  </span>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{ch.name}</div>
                  <div className="text-xs text-muted">Property: The Grand Maldivian</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className={`channel-health-dot ${ch.health}`} />
                  <span className="text-xs text-muted">{
                    ch.health === 'healthy' ? 'Healthy' :
                    ch.health === 'warning' ? 'Warning' :
                    ch.health === 'error' ? 'Error' : 'Inactive'
                  }</span>
                </div>
              </div>

              <div className="grid grid-3 mb-4" style={{ gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                <div style={{ padding: '8px 10px', background: 'var(--color-bg-elevated)', borderRadius: 'var(--radius-md)' }}>
                  <div className="text-xs text-muted">Last Sync</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 2 }}>{ch.lastSync}</div>
                </div>
                <div style={{ padding: '8px 10px', background: 'var(--color-bg-elevated)', borderRadius: 'var(--radius-md)' }}>
                  <div className="text-xs text-muted">Pending Ack</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 2, color: ch.pendingAck > 0 ? 'var(--color-warning)' : 'inherit' }}>
                    {ch.pendingAck}
                  </div>
                </div>
                <div style={{ padding: '8px 10px', background: 'var(--color-bg-elevated)', borderRadius: 'var(--radius-md)' }}>
                  <div className="text-xs text-muted">Failed Jobs</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 2, color: ch.failedJobs > 0 ? 'var(--color-error)' : 'inherit' }}>
                    {ch.failedJobs}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between" style={{ fontSize: '0.8rem' }}>
                <div className="flex items-center gap-3">
                  <span style={{ color: ch.ariStatus === 'synced' ? 'var(--color-success)' : ch.ariStatus === 'stale' ? 'var(--color-error)' : 'var(--color-text-muted)' }}>
                    ARI: {ch.ariStatus === 'synced' ? '✓ Synced' : ch.ariStatus === 'stale' ? '⚠ Stale' : '— Not connected'}
                  </span>
                  <span style={{ color: ch.mappingStatus === 'complete' ? 'var(--color-success)' : 'var(--color-warning)' }}>
                    Mapping: {ch.mappingStatus === 'complete' ? '✓ Complete' : '⚠ Incomplete'}
                  </span>
                </div>
                <div className="flex gap-2">
                  {ch.status === 'active' ? (
                    <>
                      <button className="btn btn-secondary btn-sm">Push ARI</button>
                      <button className="btn btn-ghost btn-sm">Manage</button>
                    </>
                  ) : (
                    <button className="btn btn-accent btn-sm">
                      <Plus size={12} />
                      Connect
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Error Queue */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>Error Queue</h3>
            <span className="badge badge-cancelled">{recentErrors.length} active</span>
          </div>
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Error Type</th>
                  <th>Message</th>
                  <th>Attempts</th>
                  <th>Next Retry</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recentErrors.map((err) => (
                  <tr key={err.id}>
                    <td><span style={{ fontWeight: 600 }}>{err.channel}</span></td>
                    <td><code style={{ fontSize: '0.75rem', background: 'var(--color-bg-elevated)', padding: '2px 6px', borderRadius: '4px' }}>{err.type}</code></td>
                    <td><span className="text-sm text-muted">{err.message}</span></td>
                    <td>
                      <span className={err.attempts >= 3 ? 'text-error' : 'text-muted'} style={{ fontSize: '0.8rem' }}>
                        {err.attempts}/5
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1 text-sm text-muted">
                        <Clock size={12} />
                        {err.nextRetry}
                      </div>
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-secondary btn-sm">
                          <RefreshCw size={12} />
                          Retry
                        </button>
                        <button className="btn btn-ghost btn-sm">Dismiss</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
