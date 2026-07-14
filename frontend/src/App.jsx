import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import FirmReview from './pages/FirmReview';
import DraftWizard from './pages/DraftWizard';
import ClientPortal from './pages/ClientPortal';
import DiligenceDashboard from './pages/DiligenceDashboard';
import DiligenceProject from './pages/DiligenceProject';
import ResearchHome from './pages/ResearchHome';
import ResearchChat from './pages/ResearchChat';
import ResearchAdmin from './pages/ResearchAdmin';

// Drafting Studio imports
import DraftingLayout from './components/DraftingLayout';
import DraftingWizard from './pages/DraftingWizard';
import ContractList from './pages/ContractList';
import DraftingStudio from './pages/DraftingStudio';
import TemplateLibrary from './pages/TemplateLibrary';
import ClauseLibraryPage from './pages/ClauseLibraryPage';
import SigningPortal from './pages/SigningPortal';

// Contract Management imports
import ManagementDashboard from './pages/ManagementDashboard';
import ContractRepository from './pages/ContractRepository';
import ContractDetailView from './pages/ContractDetailView';
import RenewalDashboard from './pages/RenewalDashboard';
import ObligationsTracker from './pages/ObligationsTracker';
import ContractAnalyticsPage from './pages/ContractAnalyticsPage';
import ApprovalQueue from './pages/ApprovalQueue';

// Court Intelligence imports
import CourtBoard from './pages/CourtBoard';
import CourtSearch from './pages/CourtSearch';
import TrackedCases from './pages/TrackedCases';
import CaseDetailPage from './pages/CaseDetailPage';
import CourtAnalytics from './pages/CourtAnalytics';
import CourtSettings from './pages/CourtSettings';

import './index.css';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public auth route */}
        <Route path="/login" element={<Login />} />

        {/* Client e-signature route (does not require login, validated via JWT token) */}
        <Route path="/client/sign/:token" element={<ClientPortal />} />
        
        {/* Public Signing Portal */}
        <Route path="/sign/:token" element={<SigningPortal />} />

        {/* Drafting Studio Layout Wrapper */}
        <Route 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <DraftingLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/drafting/new" element={<DraftingWizard />} />
          <Route path="/drafting/contracts" element={<ContractList />} />
          <Route path="/drafting/contracts/:id" element={<DraftingStudio />} />
          <Route path="/drafting/templates" element={<TemplateLibrary />} />
          <Route path="/drafting/clauses" element={<ClauseLibraryPage />} />
          
          {/* Contract Management Section */}
          <Route path="/management" element={<ManagementDashboard />} />
          <Route path="/management/contracts" element={<ContractRepository />} />
          <Route path="/management/contracts/:id" element={<ContractDetailView />} />
          <Route path="/management/renewals" element={<RenewalDashboard />} />
          <Route path="/management/obligations" element={<ObligationsTracker />} />
          <Route path="/management/analytics" element={<ContractAnalyticsPage />} />
          <Route path="/management/approvals" element={<ApprovalQueue />} />

          {/* Court Intelligence Section */}
          <Route path="/court/board" element={<CourtBoard />} />
          <Route path="/court/search" element={<CourtSearch />} />
          <Route path="/court/tracking" element={<TrackedCases />} />
          <Route path="/court/cases/:id" element={<CaseDetailPage />} />
          <Route path="/court/analytics" element={<CourtAnalytics />} />
          <Route path="/court/settings" element={<CourtSettings />} />
        </Route>

        {/* RBAC Protected Firm routes */}
        <Route 
          path="/firm/review/:id" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <FirmReview />
            </ProtectedRoute>
          } 
        />
        
        <Route 
          path="/firm/draft" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <DraftWizard />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/due-diligence" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <DiligenceDashboard />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/due-diligence/:projectId" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <DiligenceProject />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/legal-research" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <ResearchHome />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/legal-research/:id" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN", "ASSOCIATE"]}>
              <ResearchChat />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/legal-research/admin" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN"]}>
              <ResearchAdmin />
            </ProtectedRoute>
          } 
        />

        {/* Fallback routes */}
        <Route path="/" element={<Navigate to="/drafting/contracts" replace />} />
        <Route path="*" element={<Navigate to="/drafting/contracts" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

