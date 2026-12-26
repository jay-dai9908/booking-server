import React from 'react';
import { NavLink } from 'react-router-dom';
import { Grid, Users, MessageCircle, ShoppingBag, Menu } from 'lucide-react';

const GRID_COLS_MAP = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5'
};

export default function AdminTabBar({
  onMoreClick,
  badges = {},
  visibleLinks = null,
  userPerms = [],
  isSuper = false,
  className = ''
}) {
  const canSeeLine = Array.isArray(visibleLinks)
    ? visibleLinks.some((l) => l.to === '/admin/line')
    : Boolean(
        isSuper ||
        userPerms.includes('all') ||
        userPerms.some((p) => ['settings', 'members', 'reservations'].includes(p))
      );

  const ordersBadge = (badges.today_unpaid || 0) + (badges.self_prepay_pending_verify || 0);

  const tabs = [
    {
      to: '/admin/seating',
      label: '帶位',
      icon: Grid,
      badge: badges.today_pending_checkin > 0 ? badges.today_pending_checkin : null
    },
    {
      to: '/admin/reservations',
      label: '訂單',
      icon: Users,
      badge: ordersBadge > 0 ? ordersBadge : null
    },
    ...(canSeeLine
      ? [
          {
            to: '/admin/line',
            label: 'LINE',
            icon: MessageCircle,
            testId: 'admin-tab-line',
            badgeTestId: 'admin-tab-line-badge',
            badge: badges.line_unread_messages > 0 ? badges.line_unread_messages : null
          }
        ]
      : []),
    {
      to: '/admin/shop',
      label: '預購',
      icon: ShoppingBag,
      badge: badges.shop_pending_verify > 0 ? badges.shop_pending_verify : null
    }
  ];

  const totalCols = Math.min(5, tabs.length + 1);
  const gridColsClass = GRID_COLS_MAP[totalCols] || 'grid-cols-4';
  const hasMoreAlert = (badges.self_works_pending || 0) > 0;

  return (
    <nav className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-sg-line pb-[env(safe-area-inset-bottom)] ${className}`}>
      <div className={`h-[56px] grid ${gridColsClass} items-center`}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              data-testid={tab.testId}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center h-full select-none transition ${
                  isActive ? 'text-sg-brown' : 'text-sg-muted hover:text-sg-ink'
                }`
              }
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {tab.badge && (
                  <span
                    data-testid={tab.badgeTestId}
                    className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-sg-peach text-white text-[10px] font-bold flex items-center justify-center leading-none"
                  >
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium mt-1">{tab.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onMoreClick}
          className="flex flex-col items-center justify-center h-full select-none text-sg-muted hover:text-sg-ink transition active:scale-95"
        >
          <div className="relative">
            <Menu className="w-5 h-5" />
            {hasMoreAlert && (
              <span
                data-testid="admin-tab-more-dot"
                className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-sg-peach"
              />
            )}
          </div>
          <span className="text-[11px] font-medium mt-1">更多</span>
        </button>
      </div>
    </nav>
  );
}
