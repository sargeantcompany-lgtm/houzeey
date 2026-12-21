import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/layout/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import Listings from './pages/Listings'
import ListingDetail from './pages/ListingDetail'
import NotFound from './pages/NotFound'

// Everything else downloads only when someone opens it.
const Tours = lazy(() => import('./pages/Tours'))
const Guides = lazy(() => import('./pages/Guides'))
const GuidePage = lazy(() => import('./pages/GuidePage'))
const LiveRoom = lazy(() => import('./pages/LiveRoom'))
const Sell = lazy(() => import('./pages/Sell'))
const EditListing = lazy(() => import('./pages/EditListing'))
const MyListings = lazy(() => import('./pages/MyListings'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Messages = lazy(() => import('./pages/Messages'))
const VerifyIdentity = lazy(() => import('./pages/VerifyIdentity'))
const Inspections = lazy(() => import('./pages/Inspections'))
const Offers = lazy(() => import('./pages/Offers'))
const Settlement = lazy(() => import('./pages/Settlement'))
const Profile = lazy(() => import('./pages/Profile'))
const SavedListings = lazy(() => import('./pages/SavedListings'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Support = lazy(() => import('./pages/Support'))
const Terms = lazy(() => import('./pages/Terms'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Admin = lazy(() => import('./pages/Admin'))
const Marketing = lazy(() => import('./pages/Marketing'))
const SolicitorReview = lazy(() => import('./pages/SolicitorReview'))
const SavedSearches = lazy(() => import('./pages/SavedSearches'))
const BuyerAgents = lazy(() => import('./pages/BuyerAgents'))
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))

const signedIn = page => <ProtectedRoute>{page}</ProtectedRoute>

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<Layout />}>
            {/* Public routes */}
            <Route path="/" element={<Home />} />
            <Route path="/tours" element={<Tours />} />
            <Route path="/feed" element={<Navigate to="/tours" replace />} />
            <Route path="/buy" element={<Listings />} />
            <Route path="/listing/:id" element={<ListingDetail />} />
            <Route path="/marketplace" element={<Navigate to="/buy" replace />} />
            <Route path="/guides" element={<Guides />} />
            <Route path="/sell-my-own-home" element={<GuidePage />} />
            <Route path="/sell-my-own-home/queensland-nsw-victoria" element={<GuidePage />} />
            <Route path="/sell-my-own-home/queensland" element={<Navigate to="/sell-my-own-home/queensland-nsw-victoria" replace />} />
            <Route path="/how-much-commission-will-i-save" element={<GuidePage />} />
            <Route path="/how-to-price-your-home" element={<GuidePage />} />
            <Route path="/faq" element={<GuidePage />} />
            <Route path="/support" element={<Support />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/buyers-agents" element={<BuyerAgents />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />

            {/* Signed-in routes */}
            <Route path="/sell" element={signedIn(<Sell />)} />
            <Route path="/messages" element={signedIn(<Messages />)} />
            <Route path="/dashboard" element={signedIn(<Dashboard />)} />
            <Route path="/verify-identity" element={signedIn(<VerifyIdentity />)} />
            <Route path="/verify-identity/done" element={signedIn(<VerifyIdentity />)} />
            <Route path="/inspections/:listingId" element={signedIn(<Inspections />)} />
            <Route path="/live/:liveId" element={signedIn(<LiveRoom />)} />
            <Route path="/offers" element={signedIn(<Offers />)} />
            <Route path="/offers/:listingId" element={signedIn(<Offers />)} />
            <Route path="/offers/view/:offerId" element={signedIn(<Offers />)} />
            <Route path="/settlement/:offerId" element={signedIn(<Settlement />)} />
            <Route path="/listing/:id/edit" element={signedIn(<EditListing />)} />
            <Route path="/profile" element={signedIn(<Profile />)} />
            <Route path="/my-listings" element={signedIn(<MyListings />)} />
            <Route path="/saved" element={signedIn(<SavedListings />)} />
            <Route path="/alerts" element={signedIn(<SavedSearches />)} />
            <Route path="/notifications" element={signedIn(<Notifications />)} />
            <Route path="/admin" element={signedIn(<Admin />)} />
            <Route path="/marketing" element={signedIn(<Marketing />)} />

            <Route path="*" element={<NotFound />} />
          </Route>

          {/* Pages without the main header */}
          <Route path="/solicitor-review/:token" element={<SolicitorReview />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
