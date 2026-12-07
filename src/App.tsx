import { BrowserRouter, Route, Routes } from "react-router";
import { LiveDataProvider } from "./hooks/LiveData";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { RegisterPage } from "./pages/RegisterPage";
import { MePage } from "./pages/MePage";
import { RejoinPage } from "./pages/RejoinPage";
import { CrewPage } from "./pages/CrewPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { AdminOverview } from "./pages/admin/AdminOverview";
import { AdminEvents } from "./pages/admin/AdminEvents";
import { AdminParticipants } from "./pages/admin/AdminParticipants";
import { AdminAnnouncements } from "./pages/admin/AdminAnnouncements";

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || undefined}>
      <LiveDataProvider>
        <Routes>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="momenten" element={<AdminEvents />} />
            <Route path="deelnemers" element={<AdminParticipants />} />
            <Route path="aankondigingen" element={<AdminAnnouncements />} />
          </Route>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="me" element={<MePage />} />
            <Route path="rejoin" element={<RejoinPage />} />
            <Route path="crew" element={<CrewPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </LiveDataProvider>
    </BrowserRouter>
  );
}
