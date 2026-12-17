import { Route, Routes } from "react-router-dom";

import { ProtectedRoute, PublicOnlyRoute } from "./auth/routes";
import { Layout } from "./components/Layout";
import { CourseDetailPage } from "./pages/courses/CourseDetailPage";
import { CoursesPage } from "./pages/courses/CoursesPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ExamDetailPage } from "./pages/exams/ExamDetailPage";
import { ExamEditPage } from "./pages/exams/ExamEditPage";
import { ExamNewPage } from "./pages/exams/ExamNewPage";
import { ExamsPage } from "./pages/exams/ExamsPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { QuestionEditPage } from "./pages/questions/QuestionEditPage";
import { QuestionNewPage } from "./pages/questions/QuestionNewPage";
import { QuestionsPage } from "./pages/questions/QuestionsPage";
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
          <Route path="courses" element={<CoursesPage />} />
          {/* `:courseId` es un parámetro: /courses/3 -> courseId = "3" */}
          <Route path="courses/:courseId" element={<CourseDetailPage />} />

          {/* El banco de preguntas y las evaluaciones son solo para profesores */}
          <Route element={<ProtectedRoute roles={["teacher"]} />}>
            <Route path="courses/:courseId/questions" element={<QuestionsPage />} />
            <Route path="courses/:courseId/questions/new" element={<QuestionNewPage />} />
            <Route
              path="courses/:courseId/questions/:questionId/edit"
              element={<QuestionEditPage />}
            />
            <Route path="courses/:courseId/exams" element={<ExamsPage />} />
            <Route path="courses/:courseId/exams/new" element={<ExamNewPage />} />
            <Route path="courses/:courseId/exams/:examId" element={<ExamDetailPage />} />
            <Route path="courses/:courseId/exams/:examId/edit" element={<ExamEditPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
