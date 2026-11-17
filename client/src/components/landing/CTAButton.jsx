import { Link } from 'react-router-dom';
import { focusRing } from '../../lib/ui.js';

const VARIANTS = {
  primary:
    'bg-accent text-accent-ink shadow-[0_0_0_1px_rgb(62_230_176/0.4),0_8px_30px_-8px_rgb(62_230_176/0.6)] hover:bg-[#62eec1]',
  secondary: 'border border-line bg-surface/70 text-ink backdrop-blur hover:bg-raised',
  ghost: 'text-ink-2 hover:text-ink',
};
const SIZES = { md: 'min-h-10 px-4 text-sm', lg: 'min-h-12 px-5 text-base' };

/**
 * A call-to-action link styled as a button. `to` renders a router link; `href` a plain link.
 * `external` opens in a new tab and says so to screen readers.
 */
export default function CTAButton({
  to,
  href,
  external = false,
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors ${VARIANTS[variant]} ${SIZES[size]} ${focusRing} ${className}`;
  if (to) {
    return (
      <Link to={to} className={cls} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href}
      className={cls}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      {...rest}
    >
      {children}
      {external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}
