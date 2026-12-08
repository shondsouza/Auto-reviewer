import { Component } from 'react';
import { glassControl } from '../lib/ui.js';

/**
 * Catches a render error or a failed lazy import in the page below it and shows a friendly
 * message with a reload button, so the header and footer stay up instead of the whole app going
 * blank. The usual cause is a deploy while the tab was open: the old page chunks are gone, and a
 * reload picks up the new ones. A change of `resetKey` (the route) clears the error, so the
 * header links still lead somewhere.
 */
export default class ErrorBoundary extends Component {
  state = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="font-medium text-crit-fg">This page could not be loaded</p>
        <p className="max-w-md text-sm text-ink-2">
          A new version of AutoReviewer may have been released since this tab was opened, or the
          connection dropped. Reloading usually fixes it.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={`${glassControl} min-h-10 px-4 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-series`}
        >
          Reload page
        </button>
      </div>
    );
  }
}
