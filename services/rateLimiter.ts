import { getAuth } from '@react-native-firebase/auth';

// Universal rate limiting configuration
export const RATE_LIMITS = {
  // Social interactions

  likes: { max: 20, window: 60000 },   // 20 likes per minute
  friendRequests: { max: 5, window: 300000 }, // 5 friend requests per 5 minutes
  knocks: { max: 10, window: 3600000 }, // 10 knocks per hour
  
  // Content creation
  events: { max: 3, window: 86400000 }, // 3 events per day
  eventPosts: { max: 3, window: 3600000 }, // 3 event posts per hour
  photos: { max: 10, window: 600000 }, // 10 photo uploads per 10 minutes
  
  // Profile management
  profileUpdates: { max: 3, window: 60000 }, // 3 profile updates per minute
  usernameChanges: { max: 2, window: 3600000 }, // 2 username changes per hour
  
  // Messaging/notifications
  messages: { max: 15, window: 60000 }, // 15 messages per minute
  notifications: { max: 5, window: 60000 }, // 5 notification actions per minute
  
  // Admin/privileged actions
  adminActions: { max: 10, window: 60000 }, // 10 admin actions per minute
  dataExports: { max: 1, window: 3600000 }, // 1 data export per hour
} as const;

export type RateLimitAction = keyof typeof RATE_LIMITS;

// In-memory storage for rate limiting (resets on app restart)
const rateLimitStore: Record<string, { timestamps: number[]; lastReset: number }> = {};

// Universal rate limiting interface
export class RateLimiter {
  private static instance: RateLimiter;
  private userId: string | null = null;

  private constructor() {
    // Initialize with current user
    const auth = getAuth();
    this.userId = auth.currentUser?.uid || null;
    
    // Listen for auth state changes
    auth.onAuthStateChanged((user) => {
      this.userId = user?.uid || null;
    });
  }

  public static getInstance(): RateLimiter {
    if (!RateLimiter.instance) {
      RateLimiter.instance = new RateLimiter();
    }
    return RateLimiter.instance;
  }

  /**
   * Check if an action is allowed based on rate limits
   * @param action - The action to check
   * @param customUserId - Optional custom user ID (defaults to current user)
   * @returns true if action is allowed, false if rate limited
   */
  public checkRateLimit(action: RateLimitAction, customUserId?: string): boolean {
    console.log('🔍 === RATE LIMIT CHECK ===');
    console.log('🎯 Action:', action);
    console.log('👤 Custom User ID:', customUserId);
    console.log('👤 Current User ID:', this.userId);
    
    const userId = customUserId || this.userId;
    console.log('👤 Final User ID:', userId);
    
    if (!userId) {
      console.warn('❌ RateLimiter: No user ID available');
      return false;
    }

    const now = Date.now();
    const limit = RATE_LIMITS[action];
    const key = `${userId}_${action}`;
    
    console.log('⏰ Current time:', now);
    console.log('📊 Rate limit config:', limit);
    console.log('🔑 Store key:', key);
    
    // Initialize or reset if window has passed
    if (!rateLimitStore[key] || now - rateLimitStore[key].lastReset > limit.window) {
      console.log('🆕 Initializing/resetting rate limit store');
      rateLimitStore[key] = { timestamps: [], lastReset: now };
    }
    
    console.log('📊 Current store state:', rateLimitStore[key]);
    
    // Remove timestamps outside the current window
    const oldCount = rateLimitStore[key].timestamps.length;
    rateLimitStore[key].timestamps = rateLimitStore[key].timestamps.filter(
      timestamp => now - timestamp < limit.window
    );
    const newCount = rateLimitStore[key].timestamps.length;
    console.log(`🧹 Cleaned timestamps: ${oldCount} → ${newCount}`);
    
    // Check if limit exceeded
    if (rateLimitStore[key].timestamps.length >= limit.max) {
      console.log(`❌ Rate limit exceeded: ${rateLimitStore[key].timestamps.length}/${limit.max}`);
      return false;
    }
    
    // Add current timestamp
    rateLimitStore[key].timestamps.push(now);
    console.log(`✅ Rate limit check passed: ${rateLimitStore[key].timestamps.length}/${limit.max}`);
    return true;
  }

  /**
   * Execute a function with rate limiting
   * @param action - The action to rate limit
   * @param fn - The function to execute
   * @param customUserId - Optional custom user ID
   * @returns Promise with result or throws RateLimitError
   */
  public async executeWithRateLimit<T>(
    action: RateLimitAction, 
    fn: () => Promise<T>,
    customUserId?: string
  ): Promise<T> {
    console.log('🔄 === RATE LIMITER EXECUTE STARTED ===');
    console.log('🎯 Action:', action);
    console.log('👤 User ID:', customUserId || this.userId);
    
    const rateLimitCheck = this.checkRateLimit(action, customUserId);
    console.log('✅ Rate limit check result:', rateLimitCheck);
    
    if (!rateLimitCheck) {
      const retryAfter = this.getRetryAfter(action, customUserId);
      console.log('⏰ Rate limited, retry after:', retryAfter, 'ms');
      throw new RateLimitError(action, retryAfter);
    }

    console.log('🚀 Executing function...');
    try {
      const result = await fn();
      console.log('✅ Function executed successfully');
      return result;
    } catch (error) {
      console.error('❌ Function execution failed:', error);
      
      // If the function fails, we might want to remove the timestamp
      // to allow retry (depending on the error type)
      if (this.shouldAllowRetry(error)) {
        console.log('🔄 Removing timestamp for retry');
        this.removeLastTimestamp(action, customUserId);
      }
      throw error;
    }
  }

  /**
   * Get information about rate limit status
   * @param action - The action to check
   * @param customUserId - Optional custom user ID
   * @returns Rate limit information
   */
  public getRateLimitInfo(action: RateLimitAction, customUserId?: string) {
    const userId = customUserId || this.userId;
    if (!userId) {
      return { remaining: 0, resetIn: 0, isLimited: true };
    }

    const now = Date.now();
    const limit = RATE_LIMITS[action];
    const key = `${userId}_${action}`;
    
    if (!rateLimitStore[key]) {
      return { remaining: limit.max, resetIn: 0, isLimited: false };
    }
    
    const validTimestamps = rateLimitStore[key].timestamps.filter(
      timestamp => now - timestamp < limit.window
    );
    
    const remaining = Math.max(0, limit.max - validTimestamps.length);
    const resetIn = Math.max(0, limit.window - (now - rateLimitStore[key].lastReset));
    
    return {
      remaining,
      resetIn,
      isLimited: remaining === 0,
      limit: limit.max,
      window: limit.window
    };
  }

  /**
   * Get retry time for a rate limited action
   * @param action - The action to check
   * @param customUserId - Optional custom user ID
   * @returns Time in milliseconds until retry is allowed
   */
  public getRetryAfter(action: RateLimitAction, customUserId?: string): number {
    const info = this.getRateLimitInfo(action, customUserId);
    return info.resetIn;
  }

  /**
   * Reset rate limits for a specific action (useful for testing)
   * @param action - The action to reset
   * @param customUserId - Optional custom user ID
   */
  public resetRateLimit(action: RateLimitAction, customUserId?: string): void {
    const userId = customUserId || this.userId;
    if (!userId) return;

    const key = `${userId}_${action}`;
    delete rateLimitStore[key];
  }

  /**
   * Reset all rate limits for a user (useful for testing)
   * @param customUserId - Optional custom user ID
   */
  public resetAllRateLimits(customUserId?: string): void {
    const userId = customUserId || this.userId;
    if (!userId) return;

    Object.keys(rateLimitStore).forEach(key => {
      if (key.startsWith(`${userId}_`)) {
        delete rateLimitStore[key];
      }
    });
  }

  /**
   * Remove the last timestamp for an action (useful for failed operations)
   * @param action - The action to modify
   * @param customUserId - Optional custom user ID
   */
  private removeLastTimestamp(action: RateLimitAction, customUserId?: string): void {
    const userId = customUserId || this.userId;
    if (!userId) return;

    const key = `${userId}_${action}`;
    if (rateLimitStore[key] && rateLimitStore[key].timestamps.length > 0) {
      rateLimitStore[key].timestamps.pop();
    }
  }

  /**
   * Determine if an error should allow retry (remove timestamp)
   * @param error - The error that occurred
   * @returns true if retry should be allowed
   */
  private shouldAllowRetry(error: any): boolean {
    // Allow retry for network errors, but not for validation errors
    const networkErrors = ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTION_FAILED'];
    const validationErrors = ['VALIDATION_ERROR', 'INVALID_INPUT', 'RATE_LIMIT_ERROR'];
    
    const errorMessage = error?.message?.toUpperCase() || '';
    
    return networkErrors.some(networkError => 
      errorMessage.includes(networkError)
    ) && !validationErrors.some(validationError => 
      errorMessage.includes(validationError)
    );
  }
}

// Rate limiting error class
export class RateLimitError extends Error {
  public readonly action: RateLimitAction;
  public readonly retryAfter: number;

  constructor(action: RateLimitAction, retryAfter: number) {
    const seconds = Math.ceil(retryAfter / 1000);
    const minutes = Math.ceil(seconds / 60);
    
    let message: string;
    if (minutes >= 1) {
      message = `Rate limit exceeded for ${action}. Try again in ${minutes} minute${minutes > 1 ? 's' : ''}.`;
    } else {
      message = `Rate limit exceeded for ${action}. Try again in ${seconds} second${seconds > 1 ? 's' : ''}.`;
    }
    
    super(message);
    this.name = 'RateLimitError';
    this.action = action;
    this.retryAfter = retryAfter;
  }
}

// Convenience functions for easy usage
export const rateLimiter = RateLimiter.getInstance();

// Export commonly used functions
export const checkRateLimit = (action: RateLimitAction, userId?: string): boolean => {
  return rateLimiter.checkRateLimit(action, userId);
};

export const executeWithRateLimit = <T>(
  action: RateLimitAction, 
  fn: () => Promise<T>,
  userId?: string
): Promise<T> => {
  return rateLimiter.executeWithRateLimit(action, fn, userId);
};

export const getRateLimitInfo = (action: RateLimitAction, userId?: string) => {
  return rateLimiter.getRateLimitInfo(action, userId);
};

export const getRetryAfter = (action: RateLimitAction, userId?: string): number => {
  return rateLimiter.getRetryAfter(action, userId);
};
