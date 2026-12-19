import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Clock, AlertCircle, FileText, CheckCircle2 } from 'lucide-react';
import { useAuthFlow } from '../../context/AuthFlowContext';

export const NotificationDropdown: React.FC = () => {
  const { notifications, unreadNotificationCount, markNotificationAsRead, markAllNotificationsAsRead, setSelectedAuthId, authorizations } = useAuthFlow();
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

  const handleNotificationClick = (id: string, refPa?: string) => {
    markNotificationAsRead(id);
    if (refPa) {
      const match = authorizations.find(a => a.paNumber === refPa);
      if (match) {
        setSelectedAuthId(match.id);
        setIsOpen(false);
        navigate('/authorizations');
      }
    }
  };

  const getIcon = (type: string) => {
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
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        aria-label="View notifications"
      >
        <Bell className="w-5 h-5" />
        {unreadNotificationCount > 0 && (
          <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white font-mono tabular-nums shadow-sm">
            {unreadNotificationCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-96 max-w-[90vw] bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">Notifications</span>
              {unreadNotificationCount > 0 && (
                <span className="text-xs bg-teal-100 text-teal-800 px-2 py-0.5 rounded font-mono tabular-nums">
                  {unreadNotificationCount} new
                </span>
              )}
            </div>
            {notifications.length > 0 && (
              <button
                onClick={markAllNotificationsAsRead}
                className="inline-flex items-center gap-1 text-xs text-teal-700 hover:text-teal-900 font-medium transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No notifications at this time.
              </div>
            ) : (
              notifications.map(notif => (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif.id, notif.referencePaNumber)}
                  className={`p-3.5 hover:bg-slate-50 cursor-pointer transition-colors flex items-start gap-3 ${
                    !notif.isRead ? 'bg-teal-50/30' : ''
                  }`}
                >
                  <div className="mt-0.5 shrink-0 p-1.5 rounded-md bg-white border border-slate-200 shadow-2xs">
                    {getIcon(notif.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={`text-xs ${!notif.isRead ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'} truncate`}>
                        {notif.title}
                      </p>
                      {notif.referencePaNumber && (
                        <span className="text-[11px] font-mono text-teal-700 shrink-0 font-medium">
                          {notif.referencePaNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                      {notif.message}
                    </p>
                    <span className="text-[10px] text-slate-400 mt-1 block font-mono">
                      {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {!notif.isRead && (
                    <span className="w-2 h-2 rounded-full bg-teal-600 shrink-0 mt-1.5" />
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
