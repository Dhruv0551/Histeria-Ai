import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ConsolePage } from './pages/ConsolePage';
import { AuthPage } from './pages/AuthPage';
import { SettingsPage } from './pages/SettingsPage';
import { ManualPage } from './pages/ManualPage';

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('histeria-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
  }
  return 'dark';
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('histeria-theme', theme);
    } catch {
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<ConsolePage theme={theme} onToggleTheme={toggleTheme} />} />
          <Route path="/chat/:threadId" element={<ConsolePage theme={theme} onToggleTheme={toggleTheme} />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/docs" element={<ManualPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
