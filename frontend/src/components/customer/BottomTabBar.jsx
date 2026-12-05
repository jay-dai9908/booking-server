import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { getCustomerNavItems, isCustomerNavActive } from './customerNavItems';

export default function BottomTabBar({
  shopEnabled = true,
  className = '',
}) {
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const pathname = location.pathname;

  if (isDesktop) {
    return null;
  }

  const navItems = getCustomerNavItems(shopEnabled);
  const colsClass = navItems.length >= 3 ? 'grid-cols-3' : 'grid-cols-2';

  return (
    <nav
      aria-label="底部分頁導覽"
      className={`grid ${colsClass} bg-sg-paper border-t border-sg-line pt-2 pb-[max(10px,env(safe-area-inset-bottom))] w-full select-none ${className}`}
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isCustomerNavActive(item.key, pathname);
        return (
          <NavLink
            key={item.key}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={`grid justify-items-center gap-[2px] min-h-[48px] content-center transition ${
              active ? 'text-sg-brown font-bold' : 'text-sg-muted'
            }`}
          >
            <Icon className="w-5 h-5" strokeWidth={1.75} />
            <span className="text-[12px] leading-[1.3]">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
