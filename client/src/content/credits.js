/**
 * Unsplash photos used on the landing page, with the credit shown in the footer. Each one was
 * checked on its photo page as a free photo under the Unsplash License. `id` is the CDN image
 * id (images.unsplash.com/<id>); `page` is the photo's page on unsplash.com.
 */
export const PHOTOS = {
  hero: {
    id: 'photo-1461749280684-dccba630e2f6',
    alt: '',
    what: 'Code on a dark monitor',
    author: 'Ilya Pavlov',
    page: 'https://unsplash.com/photos/monitor-showing-java-programming-OqtafYT5kTw',
  },
  problem: {
    id: 'photo-1607799279861-4dd421887fb3',
    alt: '',
    what: 'Laptop screen with colourful code',
    author: 'Mohammad Rahmani',
    page: 'https://unsplash.com/photos/laptop-screen-displaying-colorful-code-8qEB0fTe9Vw',
  },
  engineering: {
    id: 'photo-1518770660439-4636190af475',
    alt: '',
    what: 'Macro photo of a circuit board',
    author: 'Alexandre Debiève',
    page: 'https://unsplash.com/photos/macro-photography-of-black-circuit-board-FO7JIlwjOtU',
  },
  cta: {
    id: 'photo-1550751827-4bd374c3f58b',
    alt: '',
    what: 'Teal LED circuit panel',
    author: 'Adi Goldstein',
    page: 'https://unsplash.com/photos/teal-led-panel-EUsVwEOsblE',
  },
};

export const CREDITS = Object.values(PHOTOS);

const WIDTHS = [640, 1024, 1600];

/** Quality of the hero photo (lower: it is the largest paint, and sits under a dark overlay). */
export const HERO_QUALITY = 45;

/**
 * A sized Unsplash CDN URL. Every photo sits under a dark overlay of 75% or more, so a lower
 * quality than usual is invisible and keeps the page light.
 */
export const unsplashUrl = (id, width, quality = 60) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=${quality}`;

/** `srcset` for the three widths the page uses. */
export const unsplashSrcSet = (id, quality) =>
  WIDTHS.map((w) => `${unsplashUrl(id, w, quality)} ${w}w`).join(', ');
