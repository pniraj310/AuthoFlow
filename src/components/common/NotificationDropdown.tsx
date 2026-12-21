import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  AlertCircle,
  FileText,
  CheckCircle2,
  ShieldAlert,
  Megaphone,
  Sparkles
} from 'lucide-react';
import { useAuthFlow } from '../../context/AuthFlowContext';

const CATEGORY_LABELS: Record<string, string> = {
  WELCOME: 'Welcome',
  AUTHORIZATION: 'Authorization',
  SECURITY: 'Security',
  ANNOUNCEMENT: 'Announcement',
  SYSTEM: 'System'
};

function formatCategory(category?: string): string {
  if (!category) return 'System';
  const upper = category.toUpperCase();
  if (CATEGORY_LABELS[upper]) return CATEGORY_LABELS[upper];
  return upper
    .toLowerCase()
    .split('_')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const NotificationDropdown: React.FC = () => {
  const {
    notifications,
    unreadNotificationCount,
    loadNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    setSelectedAuthId,
    authorizations
  } = useAuthFlow();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      void loadNotifications();
    }
  };

  const handleNotificationClick = (id: string, isRead: boolean, refPa?: string) => {
    if (!isRead) {
      void markNotificationAsRead(id);
    }
    if (refPa) {
      const match = authorizations.find(a => a.paNumber === refPa);
      if (match) {
        setSelectedAuthId(match.id);
        setIsOpen(false);
        navigate('/authorizations');
      }
    }
  };

  const handleMarkSingleRead = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    void markNotificationAsRead(id);
  };

  const getIcon = (type: string, category?: string) => {
    const upperCategory = (category || '').toUpperCase();
    if (upperCategory === 'WELCOME') {
      return <Sparkles className="w-4 h-4 text-teal-600" />;
    }
    if (upperCategory === 'SECURITY') {
      return <ShieldAlert className="w-4 h-4 text-amber-600" />;
    }
    if (upperCategory === 'ANNOUNCEMENT') {
      return <Megaphone className="w-4 h-4 text-indigo-600" />;
    }
    switch (type) {
      case 'ACTION_REQUIRED':
        return <AlertCircle className="w-4 h-4 text-orange-600" />;
      case 'SLA_WARNING':
        return <Clock className="w-4 h-4 text-amber-600" />;
      case 'STATUS_UPDATE':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
      default:
        return <FileText className="w-4 h-4 text-teal-600" />;
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={handleToggle}
        className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        aria-label="View notifications"
        aria-expanded={isOpen}
      >
        <Bell className="w-5 h-5" />
        {unreadNotificationCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white font-mono tabular-nums shadow-sm">
            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-96 max-w-[92vw] bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">Notifications</span>
              {unreadNotificationCount > 0 && (
                <span className="text-[11px] bg-teal-100 text-teal-800 px-2 py-0.5 rounded font-mono tabular-nums font-semibold">
                  {unreadNotificationCount} unread
                </span>
              )}
            </div>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsAsRead()}
                className="inline-flex items-center gap-1 text-xs text-teal-700 hover:text-teal-900 font-medium transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                You&apos;re all caught up. No notifications yet.
              </div>
            ) : (
              notifications.map(notif => (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif.id, notif.isRead, notif.referencePaNumber)}
                  className={`p-3.5 hover:bg-slate-50 cursor-pointer transition-colors flex items-start gap-3 ${
                    !notif.isRead ? 'bg-teal-50/40' : ''
                  }`}
                >
                  <div className="mt-0.5 shrink-0 p-1.5 rounded-md bg-white border border-slate-200 shadow-2xs">
                    {getIcon(notif.type, notif.category)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        {formatCategory(notif.category)}
                      </span>
                      {notif.referencePaNumber && (
                        <span className="text-[10px] font-mono text-teal-700 shrink-0 font-semibold">
                          {notif.referencePaNumber}
                        </span>
                      )}
                    </div>
                    <p className={`text-xs ${!notif.isRead ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'} leading-snug`}>
                      {notif.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-3 leading-relaxed">
                      {notif.message}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400 font-mono">
                        {formatTimestamp(notif.createdAt)}
                      </span>
                      {!notif.isRead && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkSingleRead(e, notif.id)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                          title="Mark as read"
                        >
                          <Check className="w-3 h-3" />
                          <span>Mark read</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {!notif.isRead && (
                    <span
                      className="w-2 h-2 rounded-full bg-teal-600 shrink-0 mt-1.5"
                      aria-label="Unread notification"
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
