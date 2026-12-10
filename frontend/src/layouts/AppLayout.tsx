import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '@/components/common/Sidebar';
import { Navbar } from '@/components/common/Navbar';
import { MobileNav } from '@/components/common/MobileNav';
import { Toaster } from 'sonner';

export const AppLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans antialiased text-slate-800">
      <Toaster position="top-right" richColors closeButton />

      {/* Desktop Fixed Left Sidebar */}
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
      />

      {/* Mobile Drawer & Bottom Navigation */}
      <MobileNav
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Right Content Wrapper: Starts cleanly after the fixed sidebar */}
      <div
        className={`min-h-screen flex flex-col transition-all duration-300 ease-in-out ${
          collapsed ? 'md:ml-20' : 'md:ml-64'
        }`}
      >
        {/* Top Navbar: Perfectly aligned, zero overlap */}
        <Navbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        {/* Main Content: Full-width responsive layout */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 w-full min-w-0">
          <Outlet />
        </main>

        {/* App Footer */}
        <footer className="w-full border-t border-slate-200/80 bg-white/80 px-4 sm:px-6 py-3 pb-20 md:pb-3 text-center text-xs font-medium text-slate-500">
          Developed by <span className="font-bold text-[#0B3B24]">Technoadviser</span>
        </footer>
      </div>
    </div>
  );
};
