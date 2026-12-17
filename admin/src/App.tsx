import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { configError } from "./lib/supabase";
import AdminLayout from "./layouts/AdminLayout";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import { ErrorBox, Spinner } from "./components/ui";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Users = lazy(() => import("./pages/Users"));
const UserDetail = lazy(() => import("./pages/UserDetail"));
const Sellers = lazy(() => import("./pages/Sellers"));
const SellerDetail = lazy(() => import("./pages/SellerDetail"));
const Products = lazy(() => import("./pages/Products"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Categories = lazy(() => import("./pages/Categories"));
const Campus = lazy(() => import("./pages/Campus"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const Finance = lazy(() => import("./pages/Finance"));
const Complaints = lazy(() => import("./pages/Complaints"));
const ComplaintDetail = lazy(() => import("./pages/ComplaintDetail"));
const Reports = lazy(() => import("./pages/Reports"));
const ActivityLog = lazy(() => import("./pages/ActivityLog"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Notifications = lazy(() => import("./pages/Notifications"));

function RequireAdmin({ children }: { children: ReactNode }) {
  const { admin, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner text="Checking your session…" />;
  if (!admin) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}

export default function App() {
  if (configError) return <div className="p-8"><ErrorBox message={`Admin portal is not configured: ${configError}`} /></div>;
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
              <Route index element={<Dashboard />} />
              <Route path="users" element={<Users />} />
              <Route path="users/:id" element={<UserDetail />} />
              <Route path="sellers" element={<Sellers />} />
              <Route path="sellers/:id" element={<SellerDetail />} />
              <Route path="products" element={<Products />} />
              <Route path="products/:id" element={<ProductDetail />} />
              <Route path="categories" element={<Categories />} />
              <Route path="campus" element={<Campus />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="finance" element={<Finance />} />
              <Route path="complaints" element={<Complaints />} />
              <Route path="complaints/:id" element={<ComplaintDetail />} />
              <Route path="reports" element={<Reports />} />
              <Route path="activity" element={<ActivityLog />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="*" element={<div className="py-20 text-center text-slate-500">Page not found.</div>} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
