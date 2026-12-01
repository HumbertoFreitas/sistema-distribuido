import { Navigate, Route, Routes } from "react-router";
import { LoginPage } from "@/features/auth";
import { GerentePage } from "@/features/gerente";
import { useAuth } from "@/shared/contexts/AuthContext";
import { ProtectedRoute } from "@/shared/routes/ProtectedRoute";
import { NotFoundPage } from "./NotFoundPage";
import { RolePlaceholder } from "./RolePlaceholders";
import { CozinhaPage } from "./CozinhaPage";

function HomeRoute() {
  const { session, loading, error } = useAuth();
  if (loading || error) return <ProtectedRoute />;
  return <Navigate to={session ? `/${session.usuario.role}` : "/login"} replace />;
}

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<HomeRoute />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/garcom" element={<ProtectedRoute allowedRoles={["garcom"]}><RolePlaceholder role="garcom" /></ProtectedRoute>} />
    <Route path="/cozinha" element={<ProtectedRoute allowedRoles={["cozinha"]}><CozinhaPage /></ProtectedRoute>} />
    <Route path="/gerente" element={<ProtectedRoute allowedRoles={["gerente"]}><GerentePage /></ProtectedRoute>} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>;
}
