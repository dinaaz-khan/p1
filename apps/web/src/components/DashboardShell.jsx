import { useCallback, useEffect, useRef, useState } from 'react';
import Menu from 'lucide-react/dist/esm/icons/menu.js';
import PanelLeftClose from 'lucide-react/dist/esm/icons/panel-left-close.js';
import PanelLeftOpen from 'lucide-react/dist/esm/icons/panel-left-open.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import { Brand } from './Brand.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import './dashboard-shell.css';

export function DashboardShell({
  role = 'user',
  groups = [],
  activeId,
  onNavigate,
  onSignOut,
  user,
  topbarActions,
  breadcrumbs = [],
  showNotifications = true,
  children
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mobileMenuButtonRef = useRef(null);
  const mobileDrawerRef = useRef(null);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    mobileMenuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeDrawer();
      if (event.key === 'Tab') {
        const focusable = mobileDrawerRef.current?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    const focusFrame = window.requestAnimationFrame(() => {
      mobileDrawerRef.current?.querySelector('button')?.focus();
    });
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [drawerOpen, closeDrawer]);

  const navigate = (id) => {
    onNavigate(id);
    closeDrawer();
  };

  const renderNav = (mobile = false) => (
    <nav className="dashboard-nav" aria-label={mobile ? 'Mobile dashboard navigation' : 'Dashboard navigation'}>
      {groups.map((group) => (
        <div className="dashboard-nav-group" key={group.label}>
          {(!collapsed || mobile) && <span className="dashboard-nav-label">{group.label}</span>}
          <div className="dashboard-nav-items">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => item.id === '__logout__' ? onSignOut?.() : navigate(item.id)}
                  className={`dashboard-nav-item ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed && !mobile ? item.label : undefined}
                >
                  {Icon ? <Icon size={18} strokeWidth={1.8} /> : null}
                  {(!collapsed || mobile) && <span>{item.label}</span>}
                  {(!collapsed || mobile) && item.badge != null && item.badge > 0 && (
                    <b className="dashboard-nav-badge">{item.badge > 99 ? '99+' : item.badge}</b>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  const displayName = user?.display_name || user?.email || 'VeloCity User';
  const initials = displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className={`dashboard-shell ${role === 'manager' ? 'dashboard-shell-manager' : ''} ${collapsed ? 'is-collapsed' : ''}`}>
      <aside className="dashboard-sidebar" aria-label={`${role} navigation`}>
        <div className="dashboard-sidebar-head">
          <Brand className="dashboard-brand" />
          <button
            type="button"
            className="dashboard-collapse-button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
        {renderNav()}
        <div className="dashboard-profile">
          <span className="dashboard-avatar">{initials}</span>
          {!collapsed && (
            <div className="dashboard-profile-copy">
              <strong>{displayName}</strong>
              <span>{role === 'manager' ? 'Manager account' : 'VeloCity member'}</span>
            </div>
          )}
          {!collapsed && (
            <button type="button" onClick={onSignOut} className="dashboard-profile-action" aria-label="Sign out">
              <LogOut size={15} />
            </button>
          )}
        </div>
      </aside>

      {drawerOpen && <button className="dashboard-drawer-backdrop" type="button" aria-label="Close navigation" onClick={closeDrawer} />}
      <aside
        ref={mobileDrawerRef}
        id="mobile-dashboard-navigation"
        className={`dashboard-mobile-drawer ${drawerOpen ? 'is-open' : ''}`}
        aria-hidden={!drawerOpen}
        aria-modal={drawerOpen || undefined}
        role="dialog"
        aria-label={`${role} mobile navigation`}
      >
        <div className="dashboard-mobile-head">
          <Brand />
          <button type="button" className="dashboard-icon-button" onClick={closeDrawer} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        {renderNav(true)}
      </aside>

      <div className="dashboard-content">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-left">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              className="dashboard-mobile-menu"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
              aria-expanded={drawerOpen}
              aria-controls="mobile-dashboard-navigation"
            >
              <Menu size={19} />
            </button>
            <div>
              {breadcrumbs.length > 0 ? (
                <div className="dashboard-breadcrumb" aria-label="Breadcrumb">
                  {breadcrumbs.map((item, index) => (
                    <span key={`${item}-${index}`}>
                      {index > 0 && <b>/</b>}
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="dashboard-context">{role === 'manager' ? 'Operations center' : 'Member dashboard'}</span>
              )}
            </div>
          </div>
          <div className="dashboard-topbar-actions">
            {topbarActions}
            {showNotifications && <NotificationBell />}
          </div>
        </header>
        <main className="dashboard-main">{children}</main>
      </div>
    </div>
  );
}
