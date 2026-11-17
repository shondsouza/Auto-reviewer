// Starts downloading the landing page's hero photo while the app bundle is still loading, so
// the largest image on "/" paints sooner. Only on "/"; other pages never fetch it. A separate
// file because the Content-Security-Policy allows no inline scripts. The srcset must match
// unsplashSrcSet(PHOTOS.hero.id, HERO_QUALITY) exactly (src/heroPreload.test.js checks it).
if (location.pathname === '/') {
  var link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.fetchPriority = 'high';
  link.imageSizes = '100vw';
  link.imageSrcset =
    'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=640&q=45 640w, https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1024&q=45 1024w, https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1600&q=45 1600w';
  document.head.appendChild(link);
}
