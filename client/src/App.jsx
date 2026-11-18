import { lazy, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { sendVisit } from './api/visits.js';
import Layout from './components/Layout.jsx';
import { SITE_URL } from './lib/links.js';
import { DashboardPage, DemoPage } from './pages/DashboardRoutes.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';
import Privacy from './pages/Privacy.jsx';

const Admin = lazy(() => import('./pages/Admin.jsx'));
const ReviewDetail = lazy(() => import('./pages/ReviewDetail.jsx'));

/** Keep <link rel="canonical"> pointing at the current page on the live domain. */
function Canonical() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', SITE_URL + pathname);
  }, [pathname]);
  return null;
}

/** Count a page view on every route change (see api/visits.js). */
function TrackVisit() {
  const { pathname } = useLocation();
  useEffect(() => {
    sendVisit(pathname);
  }, [pathname]);
  return null;
}

/** Route table. The router itself is provided in main.jsx (and by tests). */
export default function App() {
  return (
    <>
      <Canonical />
      <TrackVisit />
      <Routes>
        <Route index element={<Home />} />
        <Route element={<Layout />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="demo" element={<DemoPage />} />
          <Route path="reviews/:id" element={<ReviewDetail />} />
          <Route path="admin" element={<Admin />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
