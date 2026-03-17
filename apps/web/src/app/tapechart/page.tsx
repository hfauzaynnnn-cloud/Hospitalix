'use client';

import Sidebar from '@/components/layout/Sidebar';
import { Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';

// Generate 14 days from today
function getDates(from: Date, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    return d;
  });
}

const rooms = [
  { id: 'bv01', number: 'BV-01', type: 'Beach Villa', floor: 'Beach Level' },
  { id: 'bv02', number: 'BV-02', type: 'Beach Villa', floor: 'Beach Level' },
  { id: 'bv03', number: 'BV-03', type: 'Beach Villa', floor: 'Beach Level' },
  { id: 'bv04', number: 'BV-04', type: 'Beach Villa', floor: 'Beach Level' },
  { id: 'bv05', number: 'BV-05', type: 'Beach Villa', floor: 'Beach Level' },
  { id: 'wb01', number: 'WB-01', type: 'Water Bungalow', floor: 'Over-Water Level' },
  { id: 'wb02', number: 'WB-02', type: 'Water Bungalow', floor: 'Over-Water Level' },
  { id: 'wb03', number: 'WB-03', type: 'Water Bungalow', floor: 'Over-Water Level' },
  { id: 'wb04', number: 'WB-04', type: 'Water Bungalow', floor: 'Over-Water Level' },
  { id: 'fbv01', number: 'FBV-01', type: 'Family Villa', floor: 'Beach Level' },
  { id: 'fbv02', number: 'FBV-02', type: 'Family Villa', floor: 'Beach Level' },
];

// Sample reservation blocks: [roomId, startOffset, endOffset, guestName, status]
const blocks: [string, number, number, string, string][] = [
  ['wb01', 3, 10, 'J. Williams', 'checked-in'],
  ['bv02', 1, 4, 'P. Sharma', 'confirmed'],
  ['fbv01', 2, 7, 'M. Chen', 'confirmed'],
  ['bv04', 0, 3, 'A. Tanaka', 'checked-in'],
  ['wb03', 5, 9, 'S. O\'Brien', 'confirmed'],
  ['bv05', 0, 2, 'L. Dupont', 'checked-out'],
  ['wb02', 7, 12, 'R. Patel', 'confirmed'],
  ['bv03', 10, 13, 'E. Andersen', 'confirmed'],
];

const statusColors: Record<string, string> = {
  'confirmed': 'tape-block-confirmed',
  'checked-in': 'tape-block-checked-in',
  'checked-out': 'tape-block-blocked',
  'blocked': 'tape-block-blocked',
};

export default function TapeChartPage() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dates = getDates(today, 14);
  const todayIdx = 0;

  const getBlock = (roomId: string, dayIdx: number) => {
    return blocks.find(([rid, start, end]) => rid === roomId && dayIdx >= start && dayIdx < end);
  };

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content animate-fade-in">
        <div className="page-header">
          <div>
            <h1 className="page-title">Tape Chart</h1>
            <p className="page-subtitle">Room rack — 14-day view · The Grand Maldivian</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-secondary">
              <ChevronLeft size={15} />
            </button>
            <button className="btn btn-secondary">
              <Calendar size={15} />
              Today
            </button>
            <button className="btn btn-secondary">
              <ChevronRight size={15} />
            </button>
            <button className="btn btn-accent">
              <Plus size={15} />
              New Reservation
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 mb-4 text-xs text-muted">
          <div className="flex items-center gap-2">
            <div style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--status-confirmed)' }} />
            Confirmed
          </div>
          <div className="flex items-center gap-2">
            <div style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--status-checked-in)' }} />
            Checked In
          </div>
          <div className="flex items-center gap-2">
            <div style={{ width: 12, height: 12, borderRadius: 3, background: 'rgba(100,116,139,0.5)' }} />
            Checked Out / Blocked
          </div>
          <div className="flex items-center gap-2">
            <div style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--color-error-muted)', border: '1px solid var(--color-error)' }} />
            Out of Service
          </div>
        </div>

        <div className="tape-chart">
          {/* Header row */}
          <div className="tape-chart-header" style={{ display: 'flex' }}>
            <div className="tape-chart-room-col">Room</div>
            {dates.map((date, i) => {
              const isToday = i === todayIdx;
              const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
              const dayNum = date.getDate();
              return (
                <div key={i} className={`tape-chart-date-col ${isToday ? 'today' : ''}`}>
                  <div style={{ fontWeight: isToday ? 700 : 400 }}>{dayNum}</div>
                  <div style={{ fontSize: '0.65rem', color: isToday ? 'inherit' : 'var(--color-text-muted)' }}>{dayName}</div>
                </div>
              );
            })}
          </div>

          {/* Room rows */}
          {rooms.map((room) => (
            <div key={room.id} className="tape-chart-row">
              <div className="tape-chart-room-cell">
                <div className="tape-chart-room-number">{room.number}</div>
                <div className="tape-chart-room-type">{room.type}</div>
              </div>
              {dates.map((_, dayIdx) => {
                const block = getBlock(room.id, dayIdx);
                const isBlockStart = block && block[1] === dayIdx;
                const blockSpan = block ? block[2] - block[1] : 0;

                return (
                  <div key={dayIdx} className="tape-chart-cell" style={{ position: 'relative' }}>
                    {isBlockStart && block && (
                      <div
                        className={`tape-chart-block ${statusColors[block[4]] || 'tape-block-confirmed'}`}
                        style={{ width: `calc(${blockSpan} * 100%)`, zIndex: 2 }}
                        title={`${block[3]} · ${room.number} · ${block[4]}`}
                      >
                        {blockSpan > 1 && <span className="truncate">{block[3]}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
