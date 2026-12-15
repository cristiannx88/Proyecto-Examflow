import { Route, Routes } from "react-router-dom";

import { PublicOnlyRoute, ProtectedRoute } from "./auth/routes";
import { Layout } from "./components/Layout";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";

// La tabla de rutas. Las rutas se anidan: una ruta "sin path" con `element` solo envuelve
// a las de adentro (como un guardia en la puerta, o como el marco común de la página).
export default function App() {
  return (
    <Routes>
      {/* Solo para visitantes sin sesión */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      {/* Solo con sesión iniciada; todas comparten el Layout (cabecera) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
