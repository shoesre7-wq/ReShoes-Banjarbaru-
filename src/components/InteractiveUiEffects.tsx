import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Bluetooth, MapPin } from 'lucide-react';
import { triggerNativeHaptic } from '../utils/nativeMotion';

/**
 * Animated SVG Check Morph:
 * Smoothly morphs from an unchecked rounded ring/box into a drawn checkmark with spring scale.
 */
export const CheckMorph: React.FC<{
  checked: boolean;
  size?: number;
  className?: string;
  accent?: 'primary' | 'emerald' | 'info' | 'gold';
}> = ({ checked, size = 18, className = '', accent = 'emerald' }) => {
  const activeBg =
    accent === 'gold'
      ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
      : accent === 'info'
        ? 'border-sky-500 bg-sky-500 text-white'
        : accent === 'primary'
          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
          : 'border-emerald-500 bg-emerald-500 text-white';

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
        checked
          ? `${activeBg} rn-check-morph-pop`
          : 'border-[var(--border-strong)] bg-[var(--surface-primary)] text-transparent'
      } ${className}`}
    >
      <svg
        viewBox="0 0 18 18"
        className="h-[72%] w-[72%]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {checked ? (
          <path d="M4 9.5L7.4 12.8L14 5.5" className="rn-check-morph-path" />
        ) : (
          <circle cx="9" cy="9" r="2.2" fill="currentColor" opacity="0.28" stroke="none" />
        )}
      </svg>
    </span>
  );
};

/**
 * Interactive Toggle Switch with embedded Check Morph thumb.
 */
export const MorphToggle: React.FC<{
  checked: boolean;
  onToggle: () => void;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  accent?: 'primary' | 'emerald' | 'info' | 'gold';
  disabled?: boolean;
  compact?: boolean;
}> = ({
  checked,
  onToggle,
  label,
  sublabel,
  icon,
  accent = 'emerald',
  disabled = false,
  compact = false,
}) => {
  const trackActive =
    accent === 'gold'
      ? 'bg-[var(--brand-gold)]/25 border-[var(--brand-gold)]'
      : accent === 'info'
        ? 'bg-sky-500/20 border-sky-500/60'
        : accent === 'primary'
          ? 'bg-[var(--primary)]/15 border-[var(--primary)]'
          : 'bg-emerald-500/20 border-emerald-500/60';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        triggerNativeHaptic(checked ? 'light' : 'success');
        onToggle();
      }}
      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border text-left transition-colors ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      } ${
        checked
          ? `${trackActive}`
          : 'border-[var(--border-default)] bg-[var(--surface-secondary)]/70 hover:bg-[var(--surface-secondary)]'
      } disabled:opacity-50`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0">{icon}</span>}
        <div className="min-w-0">
          <div className="truncate text-xs font-bold text-[var(--text-primary)]">{label}</div>
          {sublabel && (
            <div className="truncate text-[10px] text-[var(--text-muted)]">{sublabel}</div>
          )}
        </div>
      </div>

      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 ${
          checked
            ? accent === 'gold'
              ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)]/30'
              : accent === 'info'
                ? 'border-sky-500 bg-sky-500/30'
                : 'border-emerald-500 bg-emerald-500/30'
            : 'border-[var(--border-strong)] bg-[var(--surface-primary)]'
        }`}
      >
        <span
          className={`transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        >
          <CheckMorph checked={checked} size={18} accent={accent} />
        </span>
      </span>
    </button>
  );
};

/**
 * Bluetooth Pulse Interactive Toggle:
 * Emits smooth concentric pulse waves ONLY while connected or actively scanning/busy.
 */
export const BluetoothPulseButton: React.FC<{
  connected: boolean;
  busy?: boolean;
  label?: string;
  sublabel?: string;
  onClick: () => void;
  disabled?: boolean;
  compact?: boolean;
}> = ({
  connected,
  busy = false,
  label,
  sublabel,
  onClick,
  disabled = false,
  compact = false,
}) => {
  const pulsing = connected || busy;

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={() => {
        triggerNativeHaptic('medium');
        onClick();
      }}
      className={`group relative flex items-center gap-2.5 rounded-xl border text-left transition-all ${
        compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
      } ${
        connected
          ? 'border-sky-500/55 bg-sky-500/12 text-[var(--text-primary)]'
          : busy
            ? 'border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 text-[var(--text-primary)]'
            : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:border-sky-500/45'
      } disabled:opacity-55`}
    >
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
        {pulsing && (
          <>
            <span
              aria-hidden="true"
              className={`rn-bt-pulse-ring absolute inset-0 rounded-full border ${
                connected ? 'border-sky-400/75 bg-sky-400/15' : 'border-[var(--brand-gold)]/75 bg-[var(--brand-gold)]/15'
              }`}
            />
            <span
              aria-hidden="true"
              className={`rn-bt-pulse-ring-delayed absolute inset-0 rounded-full border ${
                connected ? 'border-sky-400/50' : 'border-[var(--brand-gold)]/50'
              }`}
            />
          </>
        )}
        <span
          className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
            connected
              ? 'bg-sky-500 text-white shadow-sm'
              : busy
                ? 'bg-[var(--brand-gold)] text-[#031827]'
                : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border border-[var(--border-default)]'
          }`}
        >
          <Bluetooth className="h-4 w-4" />
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-extrabold">
          {label ?? (busy ? 'Menghubungkan Bluetooth...' : connected ? 'Bluetooth Thermal Aktif' : 'Hubungkan Bluetooth')}
        </div>
        {sublabel && (
          <div className="truncate text-[10px] font-medium text-[var(--text-muted)]">{sublabel}</div>
        )}
      </div>

      <CheckMorph checked={connected} size={18} accent="info" />
    </button>
  );
};

/**
 * Animated Location Pin with live radar ring when GPS is locked or locating.
 */
export const LocationPinPulse: React.FC<{
  ready: boolean;
  locating?: boolean;
  size?: 'sm' | 'md';
}> = ({ ready, locating = false, size = 'md' }) => {
  const active = ready || locating;
  const dim = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const iconDim = size === 'sm' ? 'h-4 w-4' : 'h-4.5 w-4.5';

  return (
    <span className={`relative inline-flex ${dim} shrink-0 items-center justify-center`}>
      {active && (
        <span
          aria-hidden="true"
          className={`rn-pin-radar absolute inset-1 rounded-full border ${
            ready ? 'border-emerald-400/75 bg-emerald-400/15' : 'border-sky-400/75 bg-sky-400/15'
          }`}
        />
      )}
      <span
        className={`relative z-10 flex h-full w-full items-center justify-center rounded-xl transition-colors ${
          ready
            ? 'bg-emerald-500/20 text-emerald-400'
            : locating
              ? 'bg-sky-500/20 text-sky-400'
              : 'bg-amber-500/20 text-amber-400'
        }`}
      >
        <MapPin className={`${iconDim} ${active ? 'rn-pin-bounce' : ''}`} />
      </span>
    </span>
  );
};

/**
 * Animated Notification Bell trigger that swings smoothly when toggled or when unread alerts arrive.
 */
export const NotificationBellButton: React.FC<{
  unreadCount: number;
  open: boolean;
  muted?: boolean;
  onClick: () => void;
}> = ({ unreadCount, open, muted = false, onClick }) => {
  const [swingKey, setSwingKey] = useState(0);
  const prevUnreadRef = useRef(unreadCount);

  useEffect(() => {
    if (unreadCount > prevUnreadRef.current && !muted) {
      const timer = window.setTimeout(() => {
        setSwingKey((k) => k + 1);
      }, 0);
      prevUnreadRef.current = unreadCount;
      return () => window.clearTimeout(timer);
    }
    prevUnreadRef.current = unreadCount;
    return undefined;
  }, [unreadCount, muted]);

  return (
    <button
      type="button"
      onClick={() => {
        setSwingKey((k) => k + 1);
        triggerNativeHaptic('light');
        onClick();
      }}
      aria-label="Notifikasi produksi"
      className={`relative flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border p-2 transition-colors ${
        open
          ? 'border-[var(--brand-gold)] bg-[var(--primary-tint)]/35 text-[var(--brand-gold)]'
          : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
      }`}
    >
      <span key={swingKey} className={swingKey > 0 || unreadCount > 0 ? 'rn-bell-swing inline-flex' : 'inline-flex'}>
        <Bell className="h-4 w-4" />
      </span>
      {unreadCount > 0 && (
        <span
          className={`font-mono-num absolute -right-1.5 -top-1.5 rounded-full px-1.5 text-[10px] font-extrabold text-white shadow-sm ${
            muted ? 'bg-[var(--text-muted)]' : 'bg-[var(--error)]'
          }`}
        >
          {unreadCount}
        </span>
      )}
    </button>
  );
};

/**
 * Instagram-style Long-Press Account Switcher Trigger:
 * Press & hold for ~420ms fills a crisp circular progress ring around the target and fires `onLongPress`
 * with native haptic feedback. Short tap still executes `onTap` (optional) or opens via quick fallback.
 */
export const LongPressAccountTrigger: React.FC<{
  onLongPress: () => void;
  onTap?: () => void;
  holdMs?: number;
  title?: string;
  className?: string;
  children: (state: { pressing: boolean; progress: number }) => React.ReactNode;
}> = ({ onLongPress, onTap, holdMs = 420, title, className = '', children }) => {
  const [pressing, setPressing] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const triggeredRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setPressing(false);
    setProgress(0);
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const startHold = useCallback(() => {
    clearTimers();
    triggeredRef.current = false;
    startTimeRef.current = performance.now();
    setPressing(true);
    triggerNativeHaptic('light');

    const step = () => {
      const elapsed = performance.now() - startTimeRef.current;
      const pct = Math.min(1, elapsed / holdMs);
      setProgress(pct);
      if (pct < 1 && !triggeredRef.current) {
        rafRef.current = window.requestAnimationFrame(step);
      }
    };
    rafRef.current = window.requestAnimationFrame(step);

    timerRef.current = window.setTimeout(() => {
      triggeredRef.current = true;
      clearTimers();
      triggerNativeHaptic('success');
      onLongPress();
    }, holdMs);
  }, [clearTimers, holdMs, onLongPress]);

  const finishHold = useCallback(() => {
    const wasTriggered = triggeredRef.current;
    clearTimers();
    if (!wasTriggered && onTap) {
      onTap();
    }
  }, [clearTimers, onTap]);

  return (
    <button
      type="button"
      title={title ?? 'Tekan & tahan untuk ganti akun cepat'}
      onPointerDown={(e) => {
        if (e.button !== undefined && e.button !== 0) return;
        startHold();
      }}
      onPointerUp={finishHold}
      onPointerCancel={clearTimers}
      onPointerLeave={() => {
        if (pressing) clearTimers();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        clearTimers();
        onLongPress();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onLongPress();
        }
      }}
      className={`select-none ${className}`}
    >
      {children({ pressing, progress })}
    </button>
  );
};
