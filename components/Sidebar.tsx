"use client";
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useToast } from './Toast';
import { useAuthStore } from '@/lib/store/authStore';
import { useEffect, useState } from 'react';
import { useUIStore } from '@/lib/store/uiStore';
import { useNotificationStore } from '@/lib/store/notificationStore';

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const { token, role, user, clearAuth, initialize: initializeAuth, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { initialize: initializeNotifications } = useNotificationStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeAuth();
    initializeUI();
    initializeNotifications();
    setMounted(true);
  }, [initializeAuth, initializeUI, initializeNotifications]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  // Whitelist public pages so they don't display the sidebar or redirect to login
  const publicPages = ['/login', '/', '/solutions', '/ai-hub', '/pricing', '/free-trial'];
  const isPublicPage = publicPages.includes(pathname) || pathname.startsWith('/client/sign/') || pathname.startsWith('/sign/');

  // Redirect to login if session is initialized but missing token (non-public pages only)
  const shouldRedirect = mounted && authInitialized && !token && !isPublicPage;

  useEffect(() => {
    if (shouldRedirect) {
      router.push('/login');
    }
  }, [shouldRedirect, router]);

  if (!mounted || isPublicPage || shouldRedirect) {
    return null;
  }

  const handleSignOut = () => {
    clearAuth();
    showToast("Signed out successfully.", "logout", "info");
    router.push('/login');
  };

  // Scoped navigation links depending on Role
  type NavLink = { href: string; icon: string; label: string; sub?: { href: string; icon: string; label: string }[] };

  const adminLinks: NavLink[] = [
    { href: '/dashboard', icon: 'dashboard', label: 'Firm Cockpit' },
    { href: '/inbox', icon: 'email', label: 'Firm Inbox' },
    { href: '/case-manager', icon: 'work', label: 'Matter Directory' },
    { href: '/billing', icon: 'payments', label: 'Trust & Billing' },
    { href: '/legal-research', icon: 'auto_stories', label: 'Legal Research' },
    { href: '/calendar', icon: 'calendar_today', label: 'Firm Calendar' },
    { href: '/drafting/contracts', icon: 'description', label: 'Contracts CLM' },
    { href: '/drafting/new', icon: 'add_notes', label: 'Draft Wizard', sub: [
      { href: '/drafting/templates', icon: 'article', label: 'Templates' },
      { href: '/drafting/clauses', icon: 'menu_book', label: 'Clause Library' },
    ]},
    { href: '/due-diligence', icon: 'gpp_good', label: 'Due Diligence' },
    // Hidden Court Intelligence section (unhide when requested):
    // { href: '/court/board', icon: 'gavel', label: 'Court Intelligence', sub: [
    //   { href: '/court/board', icon: 'dashboard', label: "Today's Board" },
    //   { href: '/court/search', icon: 'search', label: 'Case Search' },
    //   { href: '/court/tracking', icon: 'star', label: 'My Tracked Cases' },
    //   { href: '/court/analytics', icon: 'bar_chart', label: 'Analytics' },
    //   { href: '/court/settings', icon: 'settings', label: 'Settings' }
    // ]},
  ];

  const associateLinks: NavLink[] = [
    { href: '/dashboard', icon: 'dashboard', label: 'My Dashboard' },
    { href: '/inbox', icon: 'email', label: 'My Inbox' },
    { href: '/case-manager', icon: 'work', label: 'My Matters' },
    { href: '/billing', icon: 'payments', label: 'My Time-Logs' },
    { href: '/legal-research', icon: 'auto_stories', label: 'Legal Research' },
    { href: '/calendar', icon: 'calendar_today', label: 'My Schedule' },
    { href: '/drafting/contracts', icon: 'description', label: 'Contracts CLM' },
    { href: '/drafting/new', icon: 'add_notes', label: 'Draft Wizard', sub: [
      { href: '/drafting/templates', icon: 'article', label: 'Templates' },
      { href: '/drafting/clauses', icon: 'menu_book', label: 'Clause Library' },
    ]},
    { href: '/due-diligence', icon: 'gpp_good', label: 'Due Diligence' },
    // Hidden Court Intelligence section (unhide when requested):
    // { href: '/court/board', icon: 'gavel', label: 'Court Intelligence', sub: [
    //   { href: '/court/board', icon: 'dashboard', label: "Today's Board" },
    //   { href: '/court/search', icon: 'search', label: 'Case Search' },
    //   { href: '/court/tracking', icon: 'star', label: 'My Tracked Cases' },
    //   { href: '/court/analytics', icon: 'bar_chart', label: 'Analytics' }
    // ]},
  ];

  const links = role === 'ADMIN' ? adminLinks : associateLinks;

  return (
    <aside className={`h-screen fixed left-0 top-0 bg-white border-r border-[#e4e2e5] flex flex-col justify-between py-md z-[60] text-[#1b1b1e] transition-all duration-300 ${isCollapsed ? 'w-[72px] px-1' : 'w-[280px] px-xs'}`}>
      <div className="flex flex-col gap-xs overflow-y-auto custom-scrollbar flex-1 mb-md pr-base">
        <div className={`py-xs mb-md flex items-center ${isCollapsed ? 'justify-center' : 'px-md gap-sm'}`}>
          <div className="w-8 h-8 rounded-lg bg-[#031635] flex items-center justify-center text-white font-bold text-sm shrink-0">L</div>
          {!isCollapsed && (
            <div>
              <h1 className="font-headline-md text-headline-md font-bold text-[#031635] leading-none">
                Lex<span className="text-[#bd8a12]">Docx</span>
              </h1>
              <p className="text-[10px] text-[#75777f] font-semibold tracking-wide uppercase mt-1">
                {role === 'ADMIN' ? 'Enterprise Admin' : 'Associate Workspace'}
              </p>
            </div>
          )}
        </div>

        {user && (
          isCollapsed ? (
            <div className="flex justify-center mb-md">
              <img
                alt="Profile"
                className="w-9 h-9 rounded-full border-2 border-[#e4e2e5] cursor-pointer"
                title={`${user.firstName} ${user.lastName} (${user.title || 'Legal Professional'})`}
                src={user.avatar || "https://lh3.googleusercontent.com/aida-public/AB6AXuAZQXwLhsWKcvbdt7dgBTRv376jHzdO9jAGlNIVvW8QKuMZ_1p4NlRA0tOH8qho2hcf1O0Sjy_aAoc8e01QpxnfmPrrIiynUiFYuRhhwvCSzEP1DwF2SdhL4sCtXaRJJWEbm7U7B4fgf51rP2v8PeRBiPDG8wOpvNY68v7a_GRytTmUkcxK-WEMUO7g2Jlh9hQBaa3dou42GA0boxSYubLgnLBLfRgKpD1l_KeTds8-3ytlGDYSLGVX2CuJg2go0t7RQozWq8StNonn"}
              />
            </div>
          ) : (
            <div className="mx-md mb-md p-sm bg-[#f5f3f6] border border-[#e4e2e5] rounded-xl flex items-center gap-sm">
              <img
                alt="Profile"
                className="w-9 h-9 rounded-full border-2 border-[#e4e2e5]"
                src={user.avatar || "https://lh3.googleusercontent.com/aida-public/AB6AXuAZQXwLhsWKcvbdt7dgBTRv376jHzdO9jAGlNIVvW8QKuMZ_1p4NlRA0tOH8qho2hcf1O0Sjy_aAoc8e01QpxnfmPrrIiynUiFYuRhhwvCSzEP1DwF2SdhL4sCtXaRJJWEbm7U7B4fgf51rP2v8PeRBiPDG8wOpvNY68v7a_GRytTmUkcxK-WEMUO7g2Jlh9hQBaa3dou42GA0boxSYubLgnLBLfRgKpD1l_KeTds8-3ytlGDYSLGVX2CuJg2go0t7RQozWq8StNonn"}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1b1b1e] truncate">{user.firstName} {user.lastName}</p>
                <p className="text-[10px] text-[#75777f] truncate">{user.title || 'Legal Professional'}</p>
              </div>
            </div>
          )
        )}

        <nav className="flex flex-col gap-1">
          {links.map((link) => {
            const isActive = pathname === link.href;
            const subActive = link.sub?.some(s => pathname === s.href);
            const expanded = isActive || subActive;
            return (
              <div key={link.href}>
                <Link
                  href={link.href}
                  title={isCollapsed ? link.label : undefined}
                  className={`flex items-center rounded-lg transition-all duration-150 ${
                    isCollapsed ? 'justify-center p-sm mx-1' : 'gap-sm px-md py-sm'
                  } ${
                    isActive
                      ? 'text-[#031635] font-bold bg-[#031635]/[0.06] border-l-4 border-[#bd8a12]'
                      : 'text-[#44474e] hover:text-[#031635] hover:bg-[#f5f3f6] border-l-4 border-transparent'
                  }`}
                >
                  <span className={`material-symbols-outlined text-[20px] ${isActive || subActive ? 'text-[#bd8a12]' : 'text-[#75777f]'}`} data-icon={link.icon}>
                    {link.icon}
                  </span>
                  {!isCollapsed && <span className="font-body-md text-body-md flex-1">{link.label}</span>}
                  {!isCollapsed && link.sub && (
                    <span className="material-symbols-outlined text-[16px] text-[#75777f]">
                      {expanded ? 'expand_less' : 'expand_more'}
                    </span>
                  )}
                </Link>
                {link.sub && expanded && !isCollapsed && (
                  <div className="ml-4 flex flex-col gap-0.5 mt-0.5">
                    {link.sub.map(sub => {
                      const subIsActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          className={`flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg text-xs font-semibold transition-all border-l-2 ${
                            subIsActive
                              ? 'text-[#031635] bg-[#031635]/[0.05] border-[#bd8a12]'
                              : 'text-[#75777f] hover:text-[#031635] hover:bg-[#f5f3f6] border-transparent'
                          }`}
                        >
                          <span className={`material-symbols-outlined text-[15px] ${subIsActive ? 'text-[#bd8a12]' : 'text-[#9e9e9e]'}`}>{sub.icon}</span>
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      <div className={`flex flex-col gap-xs border-t border-[#e4e2e5] pt-sm ${isCollapsed ? 'px-1' : 'px-md'}`}>
        <button
          onClick={() => showToast(`Session role: ${role}`, "info", "info")}
          title={`Role: ${role}`}
          className={`w-full flex items-center rounded-lg text-[#75777f] hover:text-[#031635] hover:bg-[#f5f3f6] text-left bg-transparent border-none cursor-pointer text-xs font-bold uppercase tracking-wider transition-all ${
            isCollapsed ? 'justify-center py-sm' : 'gap-sm px-md py-sm'
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">verified_user</span>
          {!isCollapsed && <span>Role: {role}</span>}
        </button>
        
        <button
          onClick={handleSignOut}
          title="Sign Out"
          className={`w-full flex items-center rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-left bg-transparent border-none cursor-pointer font-bold text-sm transition-all ${
            isCollapsed ? 'justify-center py-sm' : 'gap-sm px-md py-sm'
          }`}
        >
          <span className="material-symbols-outlined">
            logout
          </span>
          {!isCollapsed && <span className="font-body-md text-body-md">Sign Out</span>}
        </button>
      </div>
    </aside>
  );
}
