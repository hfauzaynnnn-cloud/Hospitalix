'use client';

import Sidebar from '@/components/layout/Sidebar';
import { ChevronLeft, ChevronRight, Edit, Copy } from 'lucide-react';

const roomTypes = ['Beach Villa', 'Water Bungalow', 'Family Villa'];
const rates: Record<string, { rate: number; avail: number; stopSell?: boolean; minLos?: number }[]> = {
  'Beach Villa': Array.from({ length: 14 }, (_, i) => ({
    rate: 450 + Math.floor(Math.random() * 100),
    avail: Math.max(0, 5 - Math.floor(Math.random() * 4)),
    stopSell: i === 6,
    minLos: i > 3 && i < 7 ? 3 : undefined,
  })),
  'Water Bungalow': Array.from({ length: 14 }, (_, i) => ({
    rate: 750 + Math.floor(Math.random() * 120),
    avail: Math.max(0, 4 - Math.floor(Math.random() * 3)),
    stopSell: false,
  })),
  'Family Villa': Array.from({ length: 14 }, (_, i) => ({
    rate: 900 + Math.floor(Math.random() * 80),
    avail: Math.max(0, 2 - Math.floor(Math.random() * 2)),
    stopSell: i === 9,
  })),
};

function getDates(count: number) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return d;
  });
}

export default function RatesPage() {
  const dates = getDates(14);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content animate-fade-in">
        <div className="page-header">
          <div>
            <h1 className="page-title">Rate Calendar</h1>
            <p className="page-subtitle">ARI management · Restrictions · Availability</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-secondary">
              <ChevronLeft size={15} />
            </button>
            <button className="btn btn-secondary">Today</button>
            <button className="btn btn-secondary">
              <ChevronRight size={15} />
            </button>
            <div className="divider-v" />
            <button className="btn btn-secondary">
              <Copy size={14} />
              Bulk Copy
            </button>
            <button className="btn btn-accent">
              <Edit size={14} />
              Bulk Edit
            </button>
          </div>
        </div>

        {/* Room type selector */}
        <div className="flex gap-2 mb-4">
          {roomTypes.map((rt) => (
            <button key={rt} className="btn btn-secondary btn-sm">{rt}</button>
          ))}
        </div>

        {/* Rate Calendar Grid */}
        {roomTypes.map((rt) => (
          <div key={rt} className="mb-6">
            <h3 style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '10px', color: 'var(--color-text-secondary)' }}>
              {rt}
            </h3>
            <div className="rate-calendar">
              {/* Header */}
              <div className="rate-calendar-header" style={{ gridTemplateColumns: `repeat(${dates.length}, 1fr)` }}>
                {dates.map((date, i) => {
                  const isToday = date.getTime() === today.getTime();
                  return (
                    <div key={i} className="rate-calendar-day-header">
                      <div style={{ fontWeight: isToday ? 700 : 400, color: isToday ? 'var(--color-accent)' : undefined }}>
                        {date.getDate()}
                      </div>
                      <div style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-muted)', fontSize: '0.65rem' }}>
                        {date.toLocaleDateString('en-US', { weekday: 'short' })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Cells */}
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${dates.length}, 1fr)` }}>
                {rates[rt].map((cell, i) => {
                  const date = dates[i];
                  const isPast = date < today;
                  return (
                    <div
                      key={i}
                      className={`rate-calendar-cell ${cell.stopSell ? 'stop-sell' : ''} ${isPast ? 'past' : ''} ${date.getTime() === today.getTime() ? 'today' : ''}`}
                    >
                      <div className="rate-cell-date">
                        {cell.avail} avail
                      </div>
                      <div className="rate-cell-value">${cell.rate}</div>
                      {cell.stopSell && <div className="rate-cell-restriction">STOP SELL</div>}
                      {cell.minLos && !cell.stopSell && (
                        <div className="rate-cell-restriction" style={{ color: 'var(--color-warning)' }}>
                          MIN {cell.minLos}N
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </main>
    </div>
  );
}
