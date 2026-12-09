import { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';

// Pages publiques
const Home = lazy(() => import('./pages/Home'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));

// Pages Client
const Client = lazy(() => import('./pages/Client'));
const ClientScreen = lazy(() => import('./pages/Client/ClientScreen'));
const ClientDaily = lazy(() => import('./pages/Client/Daily/ClientDaily'));
const ClientCompetitions = lazy(() => import('./pages/Client/Competitions/ClientCompetitions'));
const ClientCompetitionStats = lazy(() => import('./pages/Client/Competitions/ClientCompetitionStats'));
const ClientCourses = lazy(() => import('./pages/Client/Courses/ClientCourses'));
const ClientCourseSession = lazy(() => import('./pages/Client/Courses/ClientCourseSession'));
const ClientProfile = lazy(() => import('./pages/Client/Profile/ClientProfile'));
const ClientStats = lazy(() => import('./pages/Client/Stats/ClientStats'));
const ClientMessages = lazy(() => import('./pages/Client/Messages/ClientMessages'));
const ClientClassement = lazy(() => import('./pages/Client/Classement/ClientClassement'));
const ClientFriends = lazy(() => import('./pages/Client/Friends/ClientFriends'));
const ClientHelp = lazy(() => import('./pages/Client/Help/ClientHelp'));
// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md : voies tracées par les
// grimpeurs eux-mêmes (spray-wall et, en phase 2, murs normaux). Aucun point, jamais.
const ClientRoutes = lazy(() => import('./pages/Client/Routes/ClientRoutes'));
const ClientRouteForm = lazy(() => import('./pages/Client/Routes/ClientRouteForm'));

// Pages Ouvreur
const OuvreurScreen = lazy(() => import('./pages/Ouvreur/OuvreurScreen'));
const DailyBouldersList = lazy(() => import('./pages/Ouvreur/DailyBoulders/DailyBouldersList'));
const DailyBoulderForm = lazy(() => import('./pages/Ouvreur/DailyBoulders/DailyBoulderForm'));
const CompetitionBouldersList = lazy(() => import('./pages/Ouvreur/CompetitionBoulders/CompetitionBouldersList'));
const CompetitionBoulderForm = lazy(() => import('./pages/Ouvreur/CompetitionBoulders/CompetitionBoulderForm'));
const ReportsAndStats = lazy(() => import('./pages/Ouvreur/ReportsAndStats/ReportsAndStats'));
const WallModesManager = lazy(() => import('./pages/Ouvreur/WallModes/WallModesManager'));
const BoulderStats = lazy(() => import('./pages/Ouvreur/ReportsAndStats/BoulderStats'));
const CompetitionBoulderStats = lazy(() => import('./pages/Ouvreur/ReportsAndStats/CompetitionBoulderStats'));

// Pages Moniteur
const MoniteurScreen = lazy(() => import('./pages/Moniteur/MoniteurScreen'));
const GroupsList = lazy(() => import('./pages/Moniteur/Groups/GroupsList'));
const GroupForm = lazy(() => import('./pages/Moniteur/Groups/GroupForm'));
const CoursesList = lazy(() => import('./pages/Moniteur/Courses/CoursesList'));
const CourseForm = lazy(() => import('./pages/Moniteur/Courses/CourseForm'));
const CourseDetail = lazy(() => import('./pages/Moniteur/Courses/CourseDetail'));
const ExercisesList = lazy(() => import('./pages/Moniteur/Exercises/ExercisesList'));
const ExerciseForm = lazy(() => import('./pages/Moniteur/Exercises/ExerciseForm'));
const MiniCompetitionsList = lazy(() => import('./pages/Moniteur/MiniCompetitions/MiniCompetitionsList'));
const MiniCompetitionForm = lazy(() => import('./pages/Moniteur/MiniCompetitions/MiniCompetitionForm'));
const StatsList = lazy(() => import('./pages/Moniteur/Stats/StatsList'));
const MessagesList = lazy(() => import('./pages/Moniteur/Messages/MessagesList'));

// Documents de la salle — admin, ouvreur ET moniteur (voir pages/Documents/DocumentsSalle.tsx)
const DocumentsSalle = lazy(() => import('./pages/Documents/DocumentsSalle'));

// Pages Admin
const Admin = lazy(() => import('./pages/Admin'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const AdminHomeContent = lazy(() => import('./pages/AdminHomeContent'));
const AdminCompetitionManagement = lazy(() => import('./pages/AdminCompetitionManagement'));
const AdminCompetitionList = lazy(() => import('./pages/AdminCompetitionList'));
const AdminCompetitionRegistration = lazy(() => import('./pages/AdminCompetitionRegistration'));
const AdminCompetitionStats = lazy(() => import('./pages/AdminCompetitionStats'));
const AdminCompetitionLiveDisplay = lazy(() => import('./pages/AdminCompetitionLiveDisplay'));
const CompetitionJudgeEntry = lazy(() => import('./pages/CompetitionJudgeEntry'));
const AdminAnnouncements = lazy(() => import('./pages/AdminAnnouncements'));
const AdminSeasonConfig = lazy(() => import('./pages/AdminSeasonConfig'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<div>Chargement...</div>}>
      <Routes>
        {/* ========== ROUTES PUBLIQUES ========== */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* ========== ROUTES CLIENT ========== */}
        <Route path="/client" element={<ProtectedRoute role="client"><Client /></ProtectedRoute>} />
        <Route path="/client/screen" element={<ProtectedRoute role="client"><ClientScreen /></ProtectedRoute>} />
        <Route path="/client/daily" element={<ProtectedRoute role="client"><ClientDaily /></ProtectedRoute>} />
        <Route path="/client/competitions" element={<ProtectedRoute role="client"><ClientCompetitions /></ProtectedRoute>} />
        <Route path="/client/competitions/stats" element={<ProtectedRoute role="client"><ClientCompetitionStats /></ProtectedRoute>} />
        <Route path="/client/courses" element={<ProtectedRoute role="client"><ClientCourses /></ProtectedRoute>} />
        <Route path="/client/courses/session/:sessionId" element={<ProtectedRoute role="client"><ClientCourseSession /></ProtectedRoute>} />
        <Route path="/client/profile" element={<ProtectedRoute role="client"><ClientProfile /></ProtectedRoute>} />
        <Route path="/client/stats" element={<ProtectedRoute role="client"><ClientStats /></ProtectedRoute>} />
        <Route path="/client/messages" element={<ProtectedRoute role="client"><ClientMessages /></ProtectedRoute>} />
        <Route path="/client/classement" element={<ProtectedRoute role="client"><ClientClassement /></ProtectedRoute>} />
        {/* ✅ Accessible au staff aussi : tout compte porte le rôle "client" en plus de
            ses éventuels autres rôles (voir AdminUsers.tsx + firestore.rules). */}
        <Route path="/client/friends" element={<ProtectedRoute role="client"><ClientFriends /></ProtectedRoute>} />
        <Route path="/client/aide" element={<ProtectedRoute role="client"><ClientHelp /></ProtectedRoute>} />
        {/* ✅ Voies des grimpeurs : rôle "client", donc ouvert à tout le monde, staff compris
            (tout compte porte ce rôle). Un moniteur y crée ses voies de cours. */}
        <Route path="/client/voies" element={<ProtectedRoute role="client"><ClientRoutes /></ProtectedRoute>} />
        <Route path="/client/voies/nouvelle" element={<ProtectedRoute role="client"><ClientRouteForm /></ProtectedRoute>} />

        {/* ========== ROUTES OUVREUR ========== */}
        <Route path="/ouvreur" element={<ProtectedRoute role="ouvreur"><OuvreurScreen /></ProtectedRoute>} />
        <Route path="/ouvreur/daily-boulders" element={<ProtectedRoute role="ouvreur"><DailyBouldersList /></ProtectedRoute>} />
        <Route path="/ouvreur/daily-boulders/:wall" element={<ProtectedRoute role="ouvreur"><DailyBoulderForm /></ProtectedRoute>} />
        <Route path="/ouvreur/competition-boulders" element={<ProtectedRoute role="ouvreur"><CompetitionBouldersList /></ProtectedRoute>} />
        <Route path="/ouvreur/competition-boulders/:competitionId/add" element={<ProtectedRoute role="ouvreur"><CompetitionBoulderForm /></ProtectedRoute>} />
        <Route path="/ouvreur/competition-boulders/:competitionId/edit/:boulderId" element={<ProtectedRoute role="ouvreur"><CompetitionBoulderForm /></ProtectedRoute>} />
        {/* ✅ Mode des murs et photos de référence des sections : admin OU ouvreur — c'est
            l'ouvreur qui remet un mur à zéro, mais l'admin doit pouvoir basculer le mode. */}
        <Route path="/ouvreur/murs" element={<ProtectedRoute allowedRoles={['admin', 'ouvreur']}><WallModesManager /></ProtectedRoute>} />
        <Route path="/ouvreur/reports-and-stats" element={<ProtectedRoute role="ouvreur"><ReportsAndStats /></ProtectedRoute>} />
        <Route path="/ouvreur/reports-and-stats/boulders/:wall" element={<ProtectedRoute role="ouvreur"><BoulderStats /></ProtectedRoute>} />
        <Route path="/ouvreur/reports-and-stats/competitions" element={<ProtectedRoute role="ouvreur"><CompetitionBoulderStats /></ProtectedRoute>} />

        {/* ========== ROUTES MONITEUR ========== */}
        <Route path="/moniteur" element={<ProtectedRoute role="moniteur"><MoniteurScreen /></ProtectedRoute>} />
        <Route path="/moniteur/groups" element={<ProtectedRoute role="moniteur"><GroupsList /></ProtectedRoute>} />
        <Route path="/moniteur/groups/new" element={<ProtectedRoute role="moniteur"><GroupForm /></ProtectedRoute>} />
        <Route path="/moniteur/groups/edit/:groupId" element={<ProtectedRoute role="moniteur"><GroupForm /></ProtectedRoute>} />
        <Route path="/moniteur/courses" element={<ProtectedRoute role="moniteur"><CoursesList /></ProtectedRoute>} />
        <Route path="/moniteur/courses/new" element={<ProtectedRoute role="moniteur"><CourseForm /></ProtectedRoute>} />
        <Route path="/moniteur/courses/edit/:courseId" element={<ProtectedRoute role="moniteur"><CourseForm /></ProtectedRoute>} />
        <Route path="/moniteur/courses/:courseId" element={<ProtectedRoute role="moniteur"><CourseDetail /></ProtectedRoute>} />
        <Route path="/moniteur/exercises" element={<ProtectedRoute role="moniteur"><ExercisesList /></ProtectedRoute>} />
        <Route path="/moniteur/exercises/new" element={<ProtectedRoute role="moniteur"><ExerciseForm /></ProtectedRoute>} />
        <Route path="/moniteur/exercises/edit/:exerciseId" element={<ProtectedRoute role="moniteur"><ExerciseForm /></ProtectedRoute>} />
        <Route path="/moniteur/mini-competitions" element={<ProtectedRoute role="moniteur"><MiniCompetitionsList /></ProtectedRoute>} />
        <Route path="/moniteur/mini-competitions/new" element={<ProtectedRoute role="moniteur"><MiniCompetitionForm /></ProtectedRoute>} />
        <Route path="/moniteur/mini-competitions/edit/:miniCompetitionId" element={<ProtectedRoute role="moniteur"><MiniCompetitionForm /></ProtectedRoute>} />
        <Route path="/moniteur/stats" element={<ProtectedRoute role="moniteur"><StatsList /></ProtectedRoute>} />
        <Route path="/moniteur/messages" element={<ProtectedRoute role="moniteur"><MessagesList /></ProtectedRoute>} />

        {/* ========== DOCUMENTS DE LA SALLE ========== */}
        {/* ✅ Les trois rôles de staff, pas seulement l'admin : l'ouvreur imprime l'affiche du
            barème et le moniteur donne le guide de connexion à ses nouveaux élèves.
            ⚠️ Ce garde de route est un confort de navigation, PAS une protection — les
            fichiers sont servis publiquement depuis public/docs/, et les URL partent dans le
            bundle de tout visiteur. Voir frontend/public/docs/README.md. */}
        <Route path="/documents" element={<ProtectedRoute allowedRoles={['admin', 'ouvreur', 'moniteur']}><DocumentsSalle /></ProtectedRoute>} />

        {/* ========== ROUTES ADMIN ========== */}
        <Route path="/admin" element={<ProtectedRoute role="admin"><Admin /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute role="admin"><AdminUsers /></ProtectedRoute>} />
        <Route path="/admin/home-content" element={<ProtectedRoute role="admin"><AdminHomeContent /></ProtectedRoute>} />
        <Route path="/admin/competitions/create" element={<ProtectedRoute role="admin"><AdminCompetitionManagement /></ProtectedRoute>} />
        <Route path="/admin/competitions/list" element={<ProtectedRoute role="admin"><AdminCompetitionList /></ProtectedRoute>} />
        <Route path="/admin/competitions/register" element={<ProtectedRoute role="admin"><AdminCompetitionRegistration /></ProtectedRoute>} />
        <Route path="/admin/competitions/stats" element={<ProtectedRoute role="admin"><AdminCompetitionStats /></ProtectedRoute>} />
        {/* ✅ Écran live TV (docs/plans/CONCEPTION-ecran-live-competition.md) : hors du layout
            habituel (pas de Navbar, voir Navbar.tsx), ouvert en fenêtre séparée
            depuis AdminCompetitionManagement.tsx. */}
        {/* ✅ Compétition en paramètre d'URL (docs/plans/CONCEPTION-selecteur-marge-compteur-incremental.md
            §1, 16/08/2026) : plus de sélecteur interne à l'écran, l'admin choisit
            depuis AdminCompetitionManagement.tsx. */}
        <Route path="/admin/competitions/live-display/:competitionId" element={<ProtectedRoute role="admin"><AdminCompetitionLiveDisplay /></ProtectedRoute>} />
        {/* ✅ Écran juge (docs/plans/ADDENDUM-mode-ffme-finale-annee.md §3) : admin OU ouvreur,
            accessible depuis les deux espaces (boutons dans AdminCompetitionManagement.tsx
            et Ouvreur/CompetitionBoulders/CompetitionBouldersList.tsx). */}
        <Route path="/competitions/judge-entry/:competitionId" element={<ProtectedRoute allowedRoles={['admin', 'ouvreur']}><CompetitionJudgeEntry /></ProtectedRoute>} />
        <Route path="/admin/announcements" element={<ProtectedRoute role="admin"><AdminAnnouncements /></ProtectedRoute>} />
        {/* ✅ docs/plans/CONCEPTION-classement-saisonnier.md, point 1 : fenêtre de saison paramétrable. */}
        <Route path="/admin/season-config" element={<ProtectedRoute role="admin"><AdminSeasonConfig /></ProtectedRoute>} />
      </Routes>
    </Suspense>
  );
}
