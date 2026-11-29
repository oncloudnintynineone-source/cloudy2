"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { announce } from "@/lib/ui/announcer";
import {
  resolveToast,
  type ResolvedToast,
  type ToastNotificationOptions,
} from "@/lib/ui/toastModel";

/**
 * The **Toast Notification** — the app's single confirmation surface
 * (docs/toast-notification.md). One pill floating bottom-center that carries
 * every outcome the app reports: with an `action` it is a button whose two-tone
 * fill drains as a countdown, without one it is a quiet, inert read that simply
 * goes away. A `persist` sweep grows instead of draining — the countdown to
 * something the app does by itself (the service-worker update).
 *
 * Colours come from the tone (`src/lib/ui/toastModel.ts`): the body is the
 * darker colour with its own text colour, and a lighter fill sweeps across it.
 * The fill is a full-size layer clipped at its leading edge, so the copy is
 * rendered twice — once over the body, once clipped to the fill — which keeps
 * the text legible on both tones at any sweep position.
 *
 * Announcing goes through the app's one polite live region (`announce()`); the
 * surface is deliberately not a live region of its own.
 */

export type { ToastAction, ToastNotificationOptions, ToastTone } from "@/lib/ui/toastModel";

interface ActiveToast {
  id: string;
  options: ResolvedToast;
}

interface ToastNotificationValue {
  /** Show a confirmation, replacing any current one. Returns an id for `dismiss`. */
  show: (options: ToastNotificationOptions) => string;
  /** Dismiss the current confirmation (or the given id). Starts the exit transition. */
  dismiss: (id?: string) => void;
}

const ToastContext = createContext<ToastNotificationValue | null>(null);

/** Reads the Toast Notification controls; throws outside the provider. */
export function useToastNotification(): ToastNotificationValue {
  const value = useContext(ToastContext);
  if (value === null) {
    throw new Error("useToastNotification must be used within ToastNotificationProvider");
  }
  return value;
}

/** Exit fade/slide duration; the surface stays mounted this long after dismissal. */
const EXIT_MS = 200;

let nextId = 0;

/**
 * Module-level accessor for the ~40 confirmation call sites: one line, no hook,
 * no prop drilling — the same singleton shape as `announce()`. Calls made
 * before the provider mounts (public routes) are dropped, like an announcement
 * with no live region to read it.
 */
let showListener: ((options: ToastNotificationOptions) => void) | null = null;

export function showToastNotification(options: ToastNotificationOptions): void {
  if (showListener) {
    showListener(options);
  } else if (process.env.NODE_ENV === "development") {
    console.warn("[toast] No ToastNotificationProvider is mounted — confirmation dropped.", options);
  }
}

/**
 * Context provider + host. Mount once at the app root (AppProviders) so the
 * surface survives route navigations and both accessors work anywhere.
 */
export function ToastNotificationProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ActiveToast | null>(null);
  const [closing, setClosing] = useState(false);
  const timers = useRef<{ exit: number | null; auto: number | null }>({ exit: null, auto: null });

  const clearExit = useCallback(() => {
    if (timers.current.exit !== null) {
      window.clearTimeout(timers.current.exit);
      timers.current.exit = null;
    }
  }, []);

  const clearAuto = useCallback(() => {
    if (timers.current.auto !== null) {
      window.clearTimeout(timers.current.auto);
      timers.current.auto = null;
    }
  }, []);

  const dismiss = useCallback(
    (id?: string) => {
      if (!current) return;
      if (id !== undefined && current.id !== id) return;
      clearAuto();
      clearExit();
      setClosing(true);
      timers.current.exit = window.setTimeout(() => {
        timers.current.exit = null;
        setClosing(false);
        setCurrent(null);
      }, EXIT_MS);
    },
    [current, clearAuto, clearExit],
  );

  const show = useCallback(
    (options: ToastNotificationOptions): string => {
      clearAuto();
      clearExit();
      const id = `toast-${++nextId}`;
      const resolved = resolveToast(options);
      setClosing(false);
      setCurrent({ id, options: resolved });
      announce(resolved.announcement);
      return id;
    },
    [clearAuto, clearExit],
  );

  // Publish the module accessor for the duration of the mount.
  useEffect(() => {
    showListener = (options) => {
      show(options);
    };
    return () => {
      showListener = null;
    };
  }, [show]);

  // Everything goes away on its own except a `persist` sweep, which stays until
  // it is actioned or dismissed.
  useEffect(() => {
    if (!current || current.options.persist) return;
    clearAuto();
    timers.current.auto = window.setTimeout(() => dismiss(current.id), current.options.duration);
    return () => clearAuto();
  }, [current, clearAuto, dismiss]);

  // Escape is the keyboard's way out of a surface it cannot tap.
  useEffect(() => {
    if (!current) return;
    const id = current.id;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss(id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, dismiss]);

  // Clear any pending timers on unmount.
  useEffect(() => {
    return () => {
      clearAuto();
      clearExit();
    };
  }, [clearAuto, clearExit]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {current && (
        <ToastView
          key={current.id}
          active={current}
          closing={closing}
          onDismiss={() => dismiss(current.id)}
        />
      )}
    </ToastContext.Provider>
  );
}

interface ToastViewProps {
  active: ActiveToast;
  closing: boolean;
  onDismiss: () => void;
}

/**
 * The surface itself. Actionable → a `<button>` (the tap is the point, so it
 * carries the whole copy as its accessible name) with the sweep. Inert → a plain
 * `<div>`: no action, so no focus stop and no cursor change.
 */
function ToastView({ active, closing, onDismiss }: ToastViewProps) {
  const { title, detail, action, vars, duration, persist, announcement } = active.options;
  const start = persist ? 0 : 100;
  const end = persist ? 100 : 0;
  const [progress, setProgress] = useState(action ? start : 0);

  // Advance to the target on the next frame so the CSS `transition` on the
  // fill's clip-path drives the sweep. `progress` is already `start` on mount
  // (the view is keyed by the toast id, so it remounts per `show`).
  useEffect(() => {
    if (!action) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setProgress(end));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [action, end]);

  const copy = (
    <>
      <span className="c2-toast-title">{title}</span>
      {detail ? <span className="c2-toast-detail">{detail}</span> : null}
      {action ? <span className="c2-toast-action">{action.label}</span> : null}
    </>
  );

  const style = {
    "--c2-toast-body": vars.body,
    "--c2-toast-text": vars.text,
    "--c2-toast-fill": vars.fill,
    "--c2-toast-fill-text": vars.fillText,
    "--c2-toast-progress": `${progress}%`,
    "--c2-toast-duration": `${duration}ms`,
  } as CSSProperties;

  const classes = [
    "c2-toast",
    ...(action ? [] : ["c2-toast--inert"]),
    ...(closing ? ["c2-toast-closing"] : []),
  ].join(" ");

  return (
    <div className="c2-toast-host">
      {action ? (
        <button
          type="button"
          className={classes}
          style={style}
          aria-label={announcement}
          onClick={() => {
            onDismiss();
            action.onClick();
          }}
        >
          <span className="c2-toast-copy">{copy}</span>
          <span className="c2-toast-fill" aria-hidden="true">
            <span className="c2-toast-copy c2-toast-copy-invert">{copy}</span>
          </span>
        </button>
      ) : (
        <div className={classes} style={style}>
          <span className="c2-toast-copy">{copy}</span>
        </div>
      )}
    </div>
  );
}
