import { useState } from 'react';
import type { AppUser } from '@/lib/types';
import { LanguageProvider } from '@/lib/languageContext';
import { useMobileWebState } from '@/lib/mobileWebFallback';
import { LandingPage } from '@/components/LandingPage';
import { LoginScreen } from '@/components/LoginScreen';
import { AdminDashboard } from '@/dashboards/AdminDashboard';
import { UserDashboard } from '@/dashboards/UserDashboard';
import { ParentDashboard } from '@/dashboards/ParentDashboard';
import { ChildDashboard } from '@/dashboards/ChildDashboard';

function AppContent() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [showAuth, setShowAuth] = useState(false);

  if (!user) {
    if (!showAuth) {
      return (
        <LandingPage
          onGetStarted={() => setShowAuth(true)}
          onSignIn={() => setShowAuth(true)}
        />
      );
    }
    return <LoginScreen onSignedIn={setUser} onBackToHome={() => setShowAuth(false)} />;
  }

  const signOut = () => {
    setUser(null);
    setShowAuth(false);
  };

  switch (user.role) {
    case 'admin':
      return <AdminDashboard user={user} onSignOut={signOut} />;
    case 'parent':
      return <ParentDashboard user={user} onSignOut={signOut} />;
    case 'child':
      return <ChildDashboard user={user} onSignOut={signOut} />;
    default:
      return <UserDashboard user={user} onSignOut={signOut} />;
  }
}

function App() {
  const { brightness } = useMobileWebState();
  const dimOpacity = Math.max(0, Math.min(0.65, ((100 - brightness) / 100) * 0.85));

  return (
    <LanguageProvider>
      <AppContent />
      {dimOpacity > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[999] bg-black transition-opacity duration-200"
          style={{ opacity: dimOpacity }}
        />
      )}
    </LanguageProvider>
  );
}

export default App;
