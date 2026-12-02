'use client';

import { useEffect } from 'react';
import { useNotifications } from './NotificationContext';
import { Bell, CheckCircle2, XCircle, Clock, AlertCircle, Info } from 'lucide-react';

export function NotificationBell() {
  const { unreadCount, notifications, toggleDropdown, isDropdownOpen, closeDropdown, markAsRead, dismissNotification, clearAll } = useNotifications();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-notification-dropdown]')) {
        closeDropdown();
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [closeDropdown]);

  const getIcon = (type: string) => {
    switch (type) {
      case 'cost_cap':
        return <AlertCircle className="w-4 h-4 text-[#f59e0b]" />;
      case 'failure':
        return <XCircle className="w-4 h-4 text-[#ef4444]" />;
      case 'pending_approval':
        return <Clock className="w-4 h-4 text-[#E83708]" />;
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-[#22c55e]" />;
      default:
        return <Info className="w-4 h-4 text-[#3b82f6]" />;
    }
  };

  const getIconColor = (type: string) => {
    switch (type) {
      case 'cost_cap':
        return 'text-[#f59e0b]';
      case 'failure':
        return 'text-[#ef4444]';
      case 'pending_approval':
        return 'text-[#E83708]';
      case 'success':
        return 'text-[#22c55e]';
      default:
        return 'text-[#3b82f6]';
    }
  };

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  return (
    <div className="relative" data-notification-dropdown>
      <button
        type="button"
        aria-label="Notifications"
        onClick={toggleDropdown}
        className="relative flex items-center gap-2 px-3 py-2 font-mono text-xs uppercase tracking-wider text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326] rounded-[6px] transition-colors duration-100"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#E83708] text-[#0B0C0E] font-bold text-xs leading-none font-mono flex items-center justify-center rounded-full">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isDropdownOpen && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-[#121417] border border-[#23262B] rounded-[8px] shadow-[0_12px_32px_rgba(0,0,0,0.45)] z-50 max-h-96 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between p-3 border-b border-[#23262B]">
            <span className="font-mono text-xs uppercase tracking-wider text-[#F4F1E9]">Notifications</span>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="text-xs text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Notifications List */}
          <div className="overflow-y-auto max-h-72">
            {notifications.length === 0 ? (
              <div className="p-6 text-center">
                <Bell className="w-6 h-6 text-[#9E988E] mx-auto mb-2" />
                <p className="font-sans text-xs text-[#9E988E]">No notifications</p>
              </div>
            ) : (
              notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-3 border-b border-[#23262B] hover:bg-[#181A1D] transition-colors ${
                    !notification.read ? 'bg-[#E83708]/10' : ''
                  }`}
                  onClick={() => markAsRead(notification.id)}
                >
                  <div className="flex items-start gap-2">
                    <div className={`mt-0.5 ${getIconColor(notification.type)}`}>
                      {getIcon(notification.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-mono text-xs text-[#F4F1E9] truncate">{notification.title}</p>
                      <p className="font-sans text-xs text-[#B6B0A4] mt-0.5 line-clamp-2">
                        {notification.message}
                      </p>
                      <p className="font-mono text-xs text-[#9E988E] mt-1">
                        {formatTime(notification.timestamp)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Dismiss notification"
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissNotification(notification.id);
                      }}
                      className="text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {notification.action && (
                    <a
                      href={notification.action.href}
                      onClick={(e) => e.stopPropagation()}
                      className="block mt-2 text-xs font-mono text-[#E83708] hover:text-[#F4F1E9] transition-colors"
                    >
                      {notification.action.label} →
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
