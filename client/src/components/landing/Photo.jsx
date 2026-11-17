import { HERO_QUALITY, unsplashSrcSet, unsplashUrl } from '../../content/credits.js';

/**
 * A full-bleed Unsplash photo behind a section, under a dark overlay so text stays readable.
 * Decorative (alt=""). Lazy unless `priority`, which is only for the hero.
 */
export default function Photo({ photo, priority = false, overlay = '', className = '' }) {
  const quality = priority ? HERO_QUALITY : 60;
  return (
    <div aria-hidden="true" className={`absolute inset-0 -z-10 overflow-hidden ${className}`}>
      <img
        src={unsplashUrl(photo.id, 1024, quality)}
        srcSet={unsplashSrcSet(photo.id, quality)}
        sizes="100vw"
        width="1600"
        height="1067"
        alt={photo.alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding={priority ? 'sync' : 'async'}
        className="h-full w-full object-cover"
      />
      <div className={`absolute inset-0 ${overlay}`} />
    </div>
  );
}
