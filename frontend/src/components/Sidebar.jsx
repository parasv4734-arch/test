import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { 
  FilePlus, FileText, LayoutTemplate, BookOpen, 
  Scale, ShieldCheck, Settings, LogOut, Shield,
  LayoutDashboard, RefreshCw, CheckSquare, BarChart3, ClipboardCheck
} from 'lucide-react';

export default function Sidebar() {
  const navigate = useNavigate();
  
  const handleLogout = () => {
    localStorage.removeItem("lexdocx_token");
    navigate("/login");
  };

  const navItems = [
    {
      title: "Contract Management",
      items: [
        { name: "Dashboard", path: "/management", icon: <LayoutDashboard size={18} /> },
        { name: "All Contracts", path: "/management/contracts", icon: <FileText size={18} /> },
        { name: "Renewals", path: "/management/renewals", icon: <RefreshCw size={18} /> },
        { name: "Obligations", path: "/management/obligations", icon: <CheckSquare size={18} /> },
        { name: "Analytics", path: "/management/analytics", icon: <BarChart3 size={18} /> },
        { name: "Approvals", path: "/management/approvals", icon: <ClipboardCheck size={18} /> }
      ]
    },
    {
      title: "Contract Drafting",
      items: [
        { name: "New Contract", path: "/drafting/new", icon: <FilePlus size={18} /> },
        { name: "My Contracts", path: "/drafting/contracts", icon: <FileText size={18} /> },
        { name: "Templates", path: "/drafting/templates", icon: <LayoutTemplate size={18} /> },
        { name: "Clause Library", path: "/drafting/clauses", icon: <BookOpen size={18} /> }
      ]
    },
    {
      title: "Court Intelligence",
      items: [
        { name: "Today's Board", path: "/court/board", icon: <LayoutDashboard size={18} /> },
        { name: "Case Search", path: "/court/search", icon: <Scale size={18} /> },
        { name: "My Tracked Cases", path: "/court/tracking", icon: <CheckSquare size={18} /> },
        { name: "Analytics", path: "/court/analytics", icon: <BarChart3 size={18} /> },
        { name: "Settings", path: "/court/settings", icon: <Settings size={18} /> }
      ]
    },
    {
      title: "Other Modules",
      items: [
        { name: "Legal Research", path: "/legal-research", icon: <Scale size={18} /> },
        { name: "Due Diligence", path: "/due-diligence", icon: <ShieldCheck size={18} /> }
      ]
    }
  ];

  return (
    <aside className="w-64 bg-slate-950 border-r border-slate-900 flex flex-col justify-between shrink-0 h-screen sticky top-0 text-slate-350 select-none">
      <div className="flex flex-col gap-6 p-6 overflow-y-auto custom-scrollbar flex-1">
        {/* App Logo */}
        <div className="flex items-center gap-3 py-2 border-b border-slate-900">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm">
            <Shield size={16} />
          </div>
          <div>
            <h1 className="font-bold text-white text-lg leading-none">
              Lex<span className="text-blue-500">Docx</span>
            </h1>
            <p className="text-[10px] text-slate-500 font-semibold tracking-wider uppercase mt-1">
              Studio Workspace
            </p>
          </div>
        </div>

        {/* Navigation Sections */}
        {navItems.map((sec, idx) => (
          <div key={idx} className="flex flex-col gap-2">
            <h2 className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-1 px-3">
              {sec.title}
            </h2>
            <div className="flex flex-col gap-1">
              {sec.items.map((item) => (
                <NavLink
                  key={item.name}
                  to={item.path}
                  className={({ isActive }) => 
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive 
                        ? "bg-blue-600/10 text-blue-400 border border-blue-900/40" 
                        : "hover:bg-slate-900 hover:text-slate-100 text-slate-400"
                    }`
                  }
                >
                  {item.icon}
                  <span>{item.name}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer / Sign Out */}
      <div className="p-4 border-t border-slate-900 bg-slate-950">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-400 hover:bg-red-950/15 hover:text-red-300 transition"
        >
          <LogOut size={18} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
