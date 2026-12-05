import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { DmProvider } from './context/DmContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { SocketProvider } from './context/SocketContext';
import { Navbar } from './components/Navbar';
import { DmDrawer } from './components/DmDrawer';
import { ChallengeToast } from './components/ChallengeToast';
import { LobbyPage } from './pages/LobbyPage';
import { PlayPage } from './pages/PlayPage';
import { OnlineGamePage } from './pages/OnlineGamePage';
import { AnalysisPage } from './pages/AnalysisPage';
import { OpeningsPage } from './pages/OpeningsPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { TournamentRoomPage } from './pages/TournamentRoomPage';
import { TeamsPage } from './pages/TeamsPage';
import { TeamDetailPage } from './pages/TeamDetailPage';
import { TvPage } from './pages/TvPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { AdminPage } from './pages/AdminPage';
import { ProfilePage } from './pages/ProfilePage';
import { PublicProfilePage } from './pages/PublicProfilePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PuzzlesPage } from './pages/PuzzlesPage';

export function App(): React.ReactElement {
  return (
    <BrowserRouter>
      <PreferencesProvider>
        <AuthProvider>
          <SocketProvider>
            <DmProvider>
              <div className="min-h-screen bg-[#161512] text-[#e6e1d6]">
                <Navbar />
                <ChallengeToast />
                <Routes>
                  <Route path="/" element={<LobbyPage />} />
                  <Route path="/play" element={<PlayPage />} />
                  <Route path="/game/:roomId" element={<OnlineGamePage />} />
                  <Route path="/tournaments" element={<TournamentsPage />} />
                  <Route path="/tournament/:id" element={<TournamentRoomPage />} />
                  <Route path="/teams" element={<TeamsPage />} />
                  <Route path="/team/:id" element={<TeamDetailPage />} />
                  <Route path="/tv" element={<TvPage />} />
                  <Route path="/analysis" element={<AnalysisPage />} />
                  <Route path="/openings" element={<OpeningsPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/verify-email" element={<VerifyEmailPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/player/:username" element={<PublicProfilePage />} />
                  <Route path="/leaderboard" element={<LeaderboardPage />} />
                  <Route path="/puzzles" element={<PuzzlesPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
                <DmDrawer />
              </div>
            </DmProvider>
          </SocketProvider>
        </AuthProvider>
      </PreferencesProvider>
    </BrowserRouter>
  );
}

export default App;
