'use client';

import Sidebar from '@/components/layout/Sidebar';
import {
  TrendingUp, Users, BedDouble, DollarSign, ArrowUpRight,
  AlertTriangle, CheckCircle2, Clock, Calendar, Activity,
} from 'lucide-react';

const statsData = [
  { label: 'Occupancy', value: '84%', trend: '+6%', icon: BedDouble, color: '#3b7de8', bg: 'rgba(59,125,232,0.12)' },
  { label: 'ADR', value: '$612', trend: '+$28', icon: TrendingUp, color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  { label: 'RevPAR', value: '$514', trend: '+$31', icon: DollarSign, color: '#d4a843', bg: 'rgba(212,168,67,0.12)' },
  { label: 'In-House', value: '9', trend: '9 rooms', icon: Users, color: '#a855f7', bg: 'rgba(168,85,247,0.12)' },
];

const arrivalsToday = [
  { name: 'James Williams', room: 'WB-01 · Water Bungalow', nights: 7, status: 'VIP', time: '14:00' },
  { name: 'Priya Sharma', room: 'BV-02 · Beach Villa', nights: 4, status: 'Repeat', time: '15:30' },
  { name: 'Michael Chen', room: 'FBV-01 · Family Villa', nights: 5, status: 'New', time: '12:00' },
];

const channelAlerts = [
  { channel: 'Booking.com', type: 'warning', message: '2 reservations pending acknowledgement', count: 2 },
  { channel: 'Expedia', type: 'error', message: 'ARI sync failed — 3 retry attempts', count: 3 },
  { channel: 'Agoda', type: 'success', message: 'All syncs healthy', count: 0 },
];

const hkStatus = [
  { room: 'BV-01', type: 'Beach Villa', status: 'dirty', priority: 'high' },
  { room: 'WB-02', type: 'Water Bungalow', status: 'clean', priority: 'normal' },
  { room: 'BV-03', type: 'Beach Villa', status: 'inspected', priority: 'normal' },
  { room: 'WB-04', type: 'Water Bungalow', status: 'dirty', priority: 'high' },
  { room: 'FBV-02', type: 'Family Villa', status: 'pickup', priority: 'urgent' },
];

export default function DashboardPage() {
  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content animate-fade-in">
        {/* Header */}
        <div className="page-header">
          <div>
            <h1 className="page-title">Dashboard</h1>
            <p className="page-subtitle">The Grand Maldivian · Tuesday, 17 March 2026</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-secondary">
              <Activity size={15} />
              Night Audit
            </button>
            <button className="btn btn-accent">
              <Calendar size={15} />
              New Reservation
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-4 mb-6">
          {statsData.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="stat-card">
                <div className="stat-card-header">
                  <span className="stat-card-label">{stat.label}</span>
                  <div className="stat-card-icon" style={{ background: stat.bg }}>
                    <Icon size={18} style={{ color: stat.color }} />
                  </div>
                </div>
                <div className="stat-card-value">{stat.value}</div>
                <div className="stat-card-trend">
                  <ArrowUpRight size={12} />
                  {stat.trend} vs yesterday
                </div>
              </div>
            );
          })}
        </div>

        {/* Main grid */}
        <div className="grid grid-3" style={{ gridTemplateColumns: '2fr 1fr' }}>
          {/* Arrivals Today */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>Today's Arrivals</h3>
              <span className="badge badge-confirmed">{arrivalsToday.length} arriving</span>
            </div>
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Room</th>
                    <th>Nights</th>
                    <th>ETA</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {arrivalsToday.map((arrival) => (
                    <tr key={arrival.name} className="clickable">
                      <td>
                        <div style={{ fontWeight: 500 }}>{arrival.name}</div>
                      </td>
                      <td>
                        <div className="text-sm">{arrival.room}</div>
                      </td>
                      <td>{arrival.nights}N</td>
                      <td>
                        <div className="flex items-center gap-1 text-sm text-muted">
                          <Clock size={12} />
                          {arrival.time}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${
                          arrival.status === 'VIP' ? 'badge-no-show' :
                          arrival.status === 'Repeat' ? 'badge-checked-in' : 'badge-confirmed'
                        }`}>
                          {arrival.status}
                        </span>
                      </td>
                      <td>
                        <button className="btn btn-secondary btn-sm">Check In</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Channel Status */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>Channel Status</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {channelAlerts.map((ch) => (
                  <div key={ch.channel} style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '10px', background: 'var(--color-bg-elevated)',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${ch.type === 'error' ? 'rgba(239,68,68,0.2)' : ch.type === 'warning' ? 'rgba(245,158,11,0.2)' : 'var(--color-border)'}`,
                  }}>
                    {ch.type === 'success' ? (
                      <CheckCircle2 size={16} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                    ) : ch.type === 'warning' ? (
                      <AlertTriangle size={16} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
                    ) : (
                      <AlertTriangle size={16} style={{ color: 'var(--color-error)', flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{ch.channel}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ch.message}
                      </div>
                    </div>
                    {ch.count > 0 && (
                      <span className={`badge ${ch.type === 'error' ? 'badge-cancelled' : 'badge-no-show'}`}>
                        {ch.count}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* HK Board Mini */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>Housekeeping</h3>
                <a href="/housekeeping" className="text-sm" style={{ color: 'var(--color-accent)' }}>View all</a>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {hkStatus.map((room) => (
                  <div key={room.room} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid var(--color-border)',
                  }}>
                    <div>
                      <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>{room.room}</span>
                      <span className="text-muted text-xs" style={{ marginLeft: '6px' }}>{room.type}</span>
                    </div>
                    <span className={`badge badge-${room.status}`}>{room.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
