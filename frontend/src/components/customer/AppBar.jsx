import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from './BrandLogo.jsx';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { getCustomerNavItems, isCustomerNavActive } from './customerNavItems';

export default function AppBar({
  variant = 'brandTwoLine',
  subtitle = '',
  right,
  onBack,
  showDesktopNav = false,
  shopEnabled = true,
  className = '',
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const navItems = getCustomerNavItems(shopEnabled);

  if (!subtitle && typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production') {
    console.warn('AppBar: missing subtitle prop');
  }

  const isBack = variant === 'back' || variant === 'backTwoLine';

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate(-1);
    }
  };

  return (
    <header
      className={`sticky top-0 z-30 flex items-center gap-2 lg:gap-3 bg-sg-paper border-b border-sg-line md:border-b-0 px-4 lg:px-6 pb-[10px] pt-[max(14px,env(safe-area-inset-top))] lg:py-3 ${className}`}
    >
      {isBack ? (
        <button
          type="button"
          onClick={handleBack}
          aria-label="返回"
          className="-ml-2 h-11 w-11 grid place-items-center rounded-full text-sg-ink hover:bg-sg-brown-soft/40 transition active:scale-[0.98]"
        >
          <ChevronLeft className="w-[22px] h-[22px]" strokeWidth={1.75} />
        </button>
      ) : (
        <BrandLogo size="mark" className="shrink-0" />
      )}

      <div className="grid leading-tight min-w-0">
        <span className="font-display text-[18px] leading-[1.25] font-bold text-sg-ink truncate">
          拾光製所
        </span>
        <span className="text-[12px] font-medium text-sg-muted leading-[1.25] truncate">
          {subtitle}
        </span>
      </div>

      <div className="flex-1" />

      {showDesktopNav && isDesktop && (
        <nav aria-label="主導覽" className="flex items-center gap-1 mr-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isCustomerNavActive(item.key, location.pathname);
            return (
              <NavLink
                key={item.key}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] transition ${
                  active
                    ? 'bg-sg-brown text-white font-bold shadow-2xs'
                    : 'text-sg-muted hover:text-sg-ink hover:bg-sg-bg font-medium'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={1.75} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      {right && <div className="shrink-0 flex items-center">{right}</div>}
    </header>
  );
}
