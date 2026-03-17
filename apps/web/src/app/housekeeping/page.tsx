'use client';

import Sidebar from '@/components/layout/Sidebar';
import { RefreshCw, CheckCircle2 } from 'lucide-react';

const rooms = [
  { number: 'BV-01', type: 'Beach Villa', guest: 'A. Tanaka (Check-out today)', hkStatus: 'dirty', priority: 'urgent', assigned: 'Maria S.' },
  { number: 'BV-02', type: 'Beach Villa', guest: 'Arriving P. Sharma (14:00)', hkStatus: 'dirty', priority: 'high', assigned: 'Maria S.' },
  { number: 'BV-03', type: 'Beach Villa', guest: 'In-house · J. Williams', hkStatus: 'clean', priority: 'normal', assigned: null },
  { number: 'BV-04', type: 'Beach Villa', guest: 'Vacant', hkStatus: 'inspected', priority: 'normal', assigned: null },
  { number: 'BV-05', type: 'Beach Villa', guest: 'L. Dupont (Check-out today)', hkStatus: 'pickup', priority: 'urgent', assigned: 'Carlos R.' },
  { number: 'WB-01', type: 'Water Bungalow', guest: 'In-house · J. Williams', hkStatus: 'clean', priority: 'normal', assigned: null },
  { number: 'WB-02', type: 'Water Bungalow', guest: 'Vacant', hkStatus: 'dirty', priority: 'normal', assigned: 'Ana L.' },
  { number: 'WB-03', type: 'Water Bungalow', guest: 'In-house · S. O\'Brien', hkStatus: 'clean', priority: 'normal', assigned: null },
  { number: 'WB-04', type: 'Water Bungalow', guest: 'Out of Order — Plumbing', hkStatus: 'oos', priority: 'high', assigned: 'Maintenance' },
  { number: 'FBV-01', type: 'Family Villa', guest: 'In-house · M. Chen', hkStatus: 'clean', priority: 'normal', assigned: null },
  { number: 'FBV-02', type: 'Family Villa', guest: 'Arriving M. Chen (13:00)', hkStatus: 'pickup', priority: 'urgent', assigned: 'Maria S.' },
];

const hkColors: Record<string, { label: string; badge: string }> = {
  clean: { label: 'Clean', badge: 'badge-clean' },
  dirty: { label: 'Dirty', badge: 'badge-dirty' },
  inspected: { label: 'Inspected', badge: 'badge-inspected' },
  pickup: { label: 'Pickup', badge: 'badge-pickup' },
  oos: { label: 'OOS', badge: 'badge-oos' },
};

const priorityColors: Record<string, string> = {
  urgent: 'var(--color-error)',
  high: 'var(--color-warning)',
  normal: 'var(--color-text-muted)',
};

const summary = {
  clean: rooms.filter((r) => r.hkStatus === 'clean').length,
  dirty: rooms.filter((r) => r.hkStatus === 'dirty').length,
  inspected: rooms.filter((r) => r.hkStatus === 'inspected').length,
  pickup: rooms.filter((r) => r.hkStatus === 'pickup').length,
  oos: rooms.filter((r) => r.hkStatus === 'oos').length,
};

export default function HousekeepingPage() {
  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content animate-fade-in">
        <div className="page-header">
          <div>
            <h1 className="page-title">Housekeeping Board</h1>
            <p className="page-subtitle">Room status · Task assignments · Inspections</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-secondary">
              <RefreshCw size={14} />
              Refresh
            </button>
            <button className="btn btn-accent">Auto-Assign Tasks</button>
          </div>
        </div>

        {/* Summary row */}
        <div className="grid grid-4 mb-6" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          {Object.entries(summary).map(([status, count]) => {
            const info = hkColors[status];
            return (
              <div key={status} className="stat-card">
                <div className="stat-card-label">{info.label}</div>
                <div className="stat-card-value">{count}</div>
              </div>
            );
          })}
        </div>

        {/* Room Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '12px' }}>
          {rooms.map((room) => {
            const info = hkColors[room.hkStatus];
            return (
              <div key={room.number} className="card card-sm" style={{
                borderColor: room.priority === 'urgent' ? 'rgba(239,68,68,0.3)' :
                  room.priority === 'high' ? 'rgba(245,158,11,0.2)' : 'var(--color-border)',
              }}>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '1rem' }}>{room.number}</span>
                    <span className="text-muted text-xs" style={{ marginLeft: '6px' }}>{room.type}</span>
                  </div>
                  <span className={`badge ${info.badge}`}>{info.label}</span>
                </div>
                <div className="text-sm text-muted mb-3" style={{ fontSize: '0.78rem', lineHeight: 1.4 }}>
                  {room.guest}
                </div>
                <div className="flex items-center justify-between">
                  <div style={{ fontSize: '0.72rem', color: priorityColors[room.priority], fontWeight: 600, textTransform: 'uppercase' }}>
                    {room.priority !== 'normal' ? `⚑ ${room.priority}` : ''}
                  </div>
                  {room.assigned && (
                    <div className="text-xs text-muted">{room.assigned}</div>
                  )}
                </div>
                {room.hkStatus === 'dirty' || room.hkStatus === 'pickup' ? (
                  <div className="flex gap-2 mt-3">
                    <button className="btn btn-secondary btn-sm" style={{ flex: 1, fontSize: '0.72rem' }}>Assign</button>
                    <button className="btn btn-accent btn-sm" style={{ flex: 1, fontSize: '0.72rem' }}>
                      <CheckCircle2 size={11} />
                      Mark Clean
                    </button>
                  </div>
                ) : room.hkStatus === 'clean' ? (
                  <button className="btn btn-secondary btn-sm w-full mt-3" style={{ fontSize: '0.72rem' }}>
                    <CheckCircle2 size={11} />
                    Mark Inspected
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
