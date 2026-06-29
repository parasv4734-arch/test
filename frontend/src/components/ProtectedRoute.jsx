import React from 'react';
import { Navigate } from 'react-router-dom';

export default function ProtectedRoute({ children, allowedRoles = ["ADMIN", "ASSOCIATE"] }) {
  const token = localStorage.getItem("lexdocx_token");

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  try {
    // Decode JWT payload without verifying signature (backend verifies signature)
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      window.atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const payload = JSON.parse(jsonPayload);
    
    // Normalize role string to uppercase
    const userRole = (payload.role || "").toUpperCase();
    const normalizedAllowed = allowedRoles.map(r => r.toUpperCase());

    if (!normalizedAllowed.includes(userRole)) {
      // Role not allowed
      return <Navigate to="/login" replace />;
    }
  } catch (error) {
    console.error("Token decoding failed:", error);
    localStorage.removeItem("lexdocx_token");
    return <Navigate to="/login" replace />;
  }

  return children;
}
