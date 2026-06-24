/**
 * Utility Service
 * Contains utility functions
 */

import { PublicEventInfo } from '../types/type';

// Utility functions
export const formatDate = (date: Date): string => {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const formatTime = (date: Date): string => {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export const validatePhoneNumber = (phone: string): boolean => {
  const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
  return phoneRegex.test(phone);
};

export const truncateText = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) {
    return text;
  }
  return text.substring(0, maxLength) + '...';
};

export const generateUniqueId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
};

export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) => {
  let timeout: number;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

export const throttle = <T extends (...args: any[]) => any>(
  func: T,
  limit: number
): ((...args: Parameters<T>) => void) => {
  let inThrottle: boolean;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
};

/**
 * Serializes event data for navigation parameters
 * This helps avoid code duplication when passing event data between screens
 */
export const serializeEventData = (event: PublicEventInfo): string => {
  return JSON.stringify({
    title: event.title,
    description: event.description,
    type: event.type,
    exclusivity: event.exclusivity,
    publicLocation: event.publicLocation || '',
    eventTime: event.eventTime,
    createdBy: event.createdBy,
    hostUsername: event.hostUsername,
    hostProfilePic: event.hostProfilePic,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    totalLikes: event.totalLikes || 0,
    photo: event.photo,
    coHosts: event.coHosts || []
  });
};
