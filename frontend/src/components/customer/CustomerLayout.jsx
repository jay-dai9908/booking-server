import React, { useEffect } from 'react';
import '../../styles/customer.css';
import ErrorBoundary from '../common/ErrorBoundary';
import { useToast } from './Toast';

export default function CustomerLayout({
  header,
  bottom,
  children,
  bare = false,
  desktopWidth = 'narrow', // 'narrow' | 'wide'
  mainClassName = '',
}) {
  const { show } = useToast();

  useEffect(() => {
    const origBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#F6F1EA';
    return () => {
      document.body.style.backgroundColor = origBg;
    };
  }, []);

  useEffect(() => {
    const handleSgToast = (e) => {
      if (e.detail?.message && show) {
        show(e.detail.message, e.detail.options || { type: e.detail.type || 'error' });
      }
    };
    window.addEventListener('sg-toast', handleSgToast);
    return () => {
      window.removeEventListener('sg-toast', handleSgToast);
    };
  }, [show]);

  const widthClass =
    desktopWidth === 'wide'
      ? 'max-w-[480px] md:max-w-[760px] lg:max-w-[1160px]'
      : 'max-w-[480px] md:max-w-[560px]';

  return (
    <div className="sg-app min-h-[100dvh] bg-sg-bg font-body text-sg-ink antialiased overflow-x-clip flex flex-col">
      {header && (
        <div className="sticky top-0 z-30 w-full bg-sg-paper md:border-b md:border-sg-line">
          <div className={`mx-auto w-full ${widthClass}`}>
            {header}
          </div>
        </div>
      )}
      <div className={`mx-auto flex flex-1 w-full ${widthClass} flex-col overflow-x-clip`}>
        <main
          className={`flex flex-1 flex-col gap-3 [&>*]:shrink-0 ${
            bare
              ? ''
              : 'px-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] lg:px-6 pt-[14px] lg:pt-6 pb-5 lg:pb-10'
          } ${mainClassName}`}
        >
          <ErrorBoundary>
            {children}
          </ErrorBoundary>
        </main>
        {bottom && <div className="sticky bottom-0 z-40">{bottom}</div>}
      </div>
    </div>
  );
}

