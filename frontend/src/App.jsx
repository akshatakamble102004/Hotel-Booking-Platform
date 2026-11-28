import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';
import TravellerLayout from './layouts/TravellerLayout';
import PortalLayout from './layouts/PortalLayout';
import Spinner from './components/Spinner';
import Home from './pages/public/Home';
import Login from './pages/public/Login';
import Register from './pages/public/Register';
import NotFound from './pages/public/NotFound';

// Pages are lazy-loaded so each portal only downloads its own code (maps, charts, 360° viewer).
const TravellerDashboard = lazy(() => import('./pages/traveller/Dashboard'));
const Profile = lazy(() => import('./pages/traveller/Profile'));
const Planner = lazy(() => import('./pages/traveller/Planner'));
const Recommendations = lazy(() => import('./pages/traveller/Recommendations'));
const Hotels = lazy(() => import('./pages/traveller/Hotels'));
const HotelDetails = lazy(() => import('./pages/traveller/HotelDetails'));
const Booking = lazy(() => import('./pages/traveller/Booking'));
const Bookings = lazy(() => import('./pages/traveller/Bookings'));
const BookingConfirmed = lazy(() => import('./pages/traveller/BookingConfirmed'));
const Chat = lazy(() => import('./pages/traveller/Chat'));
const ManagerDashboard = lazy(() => import('./pages/manager/Dashboard'));
const ManagerHotels = lazy(() => import('./pages/manager/Hotels'));
const ManagerRooms = lazy(() => import('./pages/manager/Rooms'));
const Analytics = lazy(() => import('./pages/manager/Analytics'));
const Growth = lazy(() => import('./pages/manager/Growth'));
const Inventory = lazy(() => import('./pages/manager/Inventory'));
const ManagerKyc = lazy(() => import('./pages/manager/Kyc'));
const ManagerBookings = lazy(() => import('./pages/manager/Bookings'));
const AdminUsers = lazy(() => import('./pages/admin/Users'));
const AdminHotels = lazy(() => import('./pages/admin/Hotels'));
const AdminBookings = lazy(() => import('./pages/admin/Bookings'));
const AdminActivity = lazy(() => import('./pages/admin/Activity'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const AdminKyc = lazy(() => import('./pages/admin/Kyc'));
const PersonalInfo = lazy(() => import('./pages/account/PersonalInfo'));
const ChangePassword = lazy(() => import('./pages/account/ChangePassword'));
const ManagerProfile = lazy(() => import('./pages/account/ManagerProfile'));

export default function App() {
  return (
    <Suspense fallback={<Spinner full />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route element={<ProtectedRoute roles={['TRAVELLER']} />}>
          <Route path="/traveller" element={<TravellerLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<TravellerDashboard />} />
            <Route path="profile" element={<Profile />} />
            <Route path="planner" element={<Planner />} />
            <Route path="recommendations" element={<Recommendations />} />
            <Route path="hotels" element={<Hotels />} />
            <Route path="hotels/:id" element={<HotelDetails />} />
            <Route path="booking" element={<Booking />} />
            <Route path="bookings" element={<Bookings />} />
            <Route path="bookings/:id/confirmed" element={<BookingConfirmed />} />
            <Route path="chat" element={<Chat />} />
            <Route path="personal-info" element={<PersonalInfo />} />
            <Route path="change-password" element={<ChangePassword />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute roles={['MANAGER']} />}>
          <Route path="/manager" element={<PortalLayout variant="manager" />}>
            <Route path="kyc" element={<ManagerKyc />} />
            {/* Account pages are available before KYC approval too (personal data, not hotel data). */}
            <Route path="profile" element={<ManagerProfile />} />
            <Route path="personal-info" element={<PersonalInfo />} />
            <Route path="change-password" element={<ChangePassword />} />
            <Route element={<ProtectedRoute roles={['MANAGER']} requireApproval />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<ManagerDashboard />} />
              <Route path="hotels" element={<ManagerHotels />} />
              <Route path="rooms" element={<ManagerRooms />} />
              <Route path="bookings" element={<ManagerBookings />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="growth" element={<Growth />} />
              <Route path="inventory" element={<Inventory key="HOTEL" scope="HOTEL" />} />
              <Route path="restaurant-inventory" element={<Inventory key="RESTAURANT" scope="RESTAURANT" />} />
            </Route>
          </Route>
        </Route>

        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route path="/admin" element={<PortalLayout variant="admin" />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="kyc" element={<AdminKyc />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="hotels" element={<AdminHotels />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="activity" element={<AdminActivity />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
