import { useState, useEffect, useCallback } from 'react';
import { rateLimiter, RateLimitAction, RateLimitError } from './rateLimiter';

/**
 * React hook for rate limiting actions
 * @param action - The action to rate limit
 * @param userId - Optional custom user ID
 * @returns Rate limiting utilities and state
 */
export const useRateLimit = (action: RateLimitAction, userId?: string) => {
  const [isLimited, setIsLimited] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [resetIn, setResetIn] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  // Update rate limit info
  const updateInfo = useCallback(() => {
    const info = rateLimiter.getRateLimitInfo(action, userId);
    setIsLimited(info.isLimited);
    setRemaining(info.remaining);
    setResetIn(info.resetIn);
  }, [action, userId]);

  // Check rate limit on mount and when action changes
  useEffect(() => {
    updateInfo();
    
    // Update every second to show countdown
    const interval = setInterval(updateInfo, 1000);
    
    return () => clearInterval(interval);
  }, [updateInfo]);

  /**
   * Execute a function with rate limiting
   * @param fn - The function to execute
   * @returns Promise with result or throws RateLimitError
   */
  const execute = useCallback(async <T>(fn: () => Promise<T>): Promise<T> => {
    setIsLoading(true);
    try {
      const result = await rateLimiter.executeWithRateLimit(action, fn, userId);
      updateInfo(); // Update info after successful execution
      return result;
    } catch (error) {
      if (error instanceof RateLimitError) {
        updateInfo(); // Update info when rate limited
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [action, userId, updateInfo]);

  /**
   * Check if action is currently rate limited
   * @returns true if rate limited
   */
  const checkLimit = useCallback((): boolean => {
    const allowed = rateLimiter.checkRateLimit(action, userId);
    updateInfo();
    return !allowed;
  }, [action, userId, updateInfo]);

  /**
   * Get formatted retry time string
   * @returns Formatted string like "2 minutes" or "30 seconds"
   */
  const getRetryTimeString = useCallback((): string => {
    if (resetIn === 0) return '';
    
    const minutes = Math.floor(resetIn / 60000);
    const seconds = Math.floor((resetIn % 60000) / 1000);
    
    if (minutes > 0) {
      return `${minutes} minute${minutes > 1 ? 's' : ''}`;
    } else {
      return `${seconds} second${seconds > 1 ? 's' : ''}`;
    }
  }, [resetIn]);

  return {
    // State
    isLimited,
    remaining,
    resetIn,
    isLoading,
    
    // Actions
    execute,
    checkLimit,
    
    // Utilities
    getRetryTimeString,
    updateInfo,
  };
};

/**
 * Hook for simple rate limit checking (no execution)
 * @param action - The action to check
 * @param userId - Optional custom user ID
 * @returns Rate limit status
 */
export const useRateLimitStatus = (action: RateLimitAction, userId?: string) => {
  const [isLimited, setIsLimited] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [resetIn, setResetIn] = useState(0);

  const updateInfo = useCallback(() => {
    const info = rateLimiter.getRateLimitInfo(action, userId);
    setIsLimited(info.isLimited);
    setRemaining(info.remaining);
    setResetIn(info.resetIn);
  }, [action, userId]);

  useEffect(() => {
    updateInfo();
    const interval = setInterval(updateInfo, 1000);
    return () => clearInterval(interval);
  }, [updateInfo]);

  return {
    isLimited,
    remaining,
    resetIn,
    updateInfo,
  };
};

/**
 * Hook for rate limit progress (useful for progress bars)
 * @param action - The action to track
 * @param userId - Optional custom user ID
 * @returns Progress information
 */
export const useRateLimitProgress = (action: RateLimitAction, userId?: string) => {
  const { isLimited, remaining, resetIn } = useRateLimitStatus(action, userId);
  
  const info = rateLimiter.getRateLimitInfo(action, userId);
  const total = info.limit;
  const used = total - remaining;
  const progress = total > 0 ? (used / total) * 100 : 0;
  
  return {
    isLimited,
    remaining,
    resetIn,
    total,
    used,
    progress,
  };
};
