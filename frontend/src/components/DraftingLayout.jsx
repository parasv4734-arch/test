import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';

export default function DraftingLayout() {
  return (
    <div className="flex min-h-screen bg-[#070b13] text-[#e2e8f0] font-sans">
      <Sidebar />
      <main className="flex-1 flex flex-col overflow-y-auto max-h-screen relative">
        <Outlet />
      </main>
    </div>
  );
}
