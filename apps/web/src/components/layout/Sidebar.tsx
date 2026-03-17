'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarCheck,
  CalendarX,
  Users,
  BedDouble,
  DollarSign,
  Sparkles,
  Calendar,
  Activity,
  AlertCircle,
  Settings,
  BarChart3,
  Moon,
  Globe,
  ChevronRight,
  Hotel,
} from 'lucide-react';

const navigation = [
  {
    section: 'Operations',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/arrivals', label: 'Arrivals', icon: CalendarCheck },
      { href: '/departures', label: 'Departures', icon: CalendarX },
      { href: '/inhouse', label: 'In-House', icon: Hotel },
      { href: '/tapechart', label: 'Tape Chart', icon: BedDouble },
    ],
  },
  {
    section: 'Reservations',
    items: [
      { href: '/reservations', label: 'Reservations', icon: Calendar },
      { href: '/guests', label: 'Guests', icon: Users },
    ],
  },
  {
    section: 'Revenue',
    items: [
      { href: '/folios', label: 'Billing & Folios', icon: DollarSign },
      { href: '/rates', label: 'Rate Calendar', icon: BarChart3 },
    ],
  },
  {
    section: 'Housekeeping',
    items: [
      { href: '/housekeeping', label: 'HK Board', icon: Sparkles },
    ],
  },
  {
    section: 'Channels',
    items: [
      { href: '/channels', label: 'Channel Manager', icon: Globe },
      { href: '/channels/errors', label: 'Sync Errors', icon: AlertCircle, badge: 3 },
    ],
  },
  {
    section: 'Analytics',
    items: [
      { href: '/reports', label: 'Reports', icon: Activity },
      { href: '/night-audit', label: 'Night Audit', icon: Moon },
    ],
  },
  {
    section: 'Admin',
    items: [
      { href: '/settings/property', label: 'Settings', icon: Settings },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href);

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-mark">H</div>
        <div>
          <div className="sidebar-logo-text">Hospitalix</div>
          <span className="sidebar-logo-tagline">Hospitality OS</span>
        </div>
      </div>

      {/* Property Switcher */}
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 10px', background: 'var(--color-bg-elevated)',
          borderRadius: 'var(--radius-md)', cursor: 'pointer',
          border: '1px solid var(--color-border)',
        }}>
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
              The Grand Maldivian
            </div>
            <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>TGM · Maldives</div>
          </div>
          <ChevronRight size={14} style={{ color: 'var(--color-text-muted)' }} />
        </div>
      </div>

      {/* Navigation */}
      {navigation.map((group) => (
        <div key={group.section} className="sidebar-section">
          <div className="sidebar-section-label">{group.section}</div>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-item ${isActive(item.href) ? 'active' : ''}`}
              >
                <Icon size={16} className="sidebar-icon" />
                <span style={{ flex: 1 }}>{item.label}</span>
                {'badge' in item && item.badge ? (
                  <span className="sidebar-badge">{item.badge}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}

      {/* User block at bottom */}
      <div style={{ marginTop: 'auto', padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '8px 10px', borderRadius: 'var(--radius-md)',
          cursor: 'pointer',
        }}
          className="sidebar-item"
        >
          <div style={{
            width: 28, height: 28, borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--color-primary) 0%, var(--color-accent) 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.75rem', fontWeight: 700, color: '#fff', flexShrink: 0,
          }}>SA</div>
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Super Admin
            </div>
            <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>admin@hospitalix.com</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
