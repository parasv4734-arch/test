import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import FirmReview from './pages/FirmReview';
import DraftWizard from './pages/DraftWizard';
import ClientPortal from './pages/ClientPortal';
import CauseListConfig from './pages/CauseListConfig';
import DiligenceDashboard from './pages/DiligenceDashboard';
import DiligenceProject from './pages/DiligenceProject';
import ResearchHome from './pages/ResearchHome';
import ResearchChat from './pages/ResearchChat';
import ResearchAdmin from './pages/ResearchAdmin';

import './index.css';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public auth route */}
        <Route path="/login" element={<Login />} />

        {/* Client e-signature route (does not require login, validated via JWT token) */}
        <Route path="/client/sign/:token" element={<ClientPortal />} />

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
          path="/settings/court-board" 
          element={
            <ProtectedRoute allowedRoles={["ADMIN"]}>
              <CauseListConfig />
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
        <Route path="/" element={<Navigate to="/firm/draft" replace />} />
        <Route path="*" element={<Navigate to="/firm/draft" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
