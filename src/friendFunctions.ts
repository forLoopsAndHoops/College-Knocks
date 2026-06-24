/**
 * Friend System Cloud Functions
 * Handles friend requests, acceptances, and rejections
 */

import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { HttpsError } from "firebase-functions/v2/https";

/**
 * A simplified rate-limiting helper.
 * It checks if the user has exceeded the rate limit and records the current timestamp.
 * This function should be called inside a Firestore transaction for atomic updates.
 * @param transaction The current Firestore transaction object.
 * @param userId The ID of the user.
 * @param actionType The type of action being performed (e.g., 'sendFriendRequest').
 * @param rateLimitCount The maximum number of actions allowed.
 * @param rateLimitWindowMs The time window in milliseconds for the rate limit.
 * @returns A boolean indicating if the rate limit has been exceeded.
 */
async function checkRateLimit(
  transaction: admin.firestore.Transaction,
  userId: string,
  actionType: string,
  rateLimitCount: number,
  rateLimitWindowMs: number
): Promise<boolean> {
  const now = admin.firestore.Timestamp.now();
  const rateLimitRef = admin.firestore().collection("rateLimits").doc(userId);
  const rateLimitDoc = await transaction.get(rateLimitRef);

  const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() || {} : {};
  const requestTimestamps = rateLimitData[actionType] || [];
  
  // Filter out timestamps older than the rate limit window
  const recentTimestamps = requestTimestamps.filter(
    (timestamp: admin.firestore.Timestamp) => now.toMillis() - timestamp.toMillis() < rateLimitWindowMs
  );

  // Check if adding this request would exceed the rate limit
  const wouldExceedLimit = recentTimestamps.length >= rateLimitCount;
  
  if (!wouldExceedLimit) {
    // Only add timestamp if we're not at the limit
    const newTimestamps = [...recentTimestamps, now];
    transaction.set(rateLimitRef, { [actionType]: newTimestamps }, { merge: true });
  }

  // Return true if the rate limit would be exceeded
  return wouldExceedLimit;
}

// Validation function for usernames (no emojis, spaces, or special characters)
const validateUsername = (fieldName: string, value: string, maxLength: number): string => {
  if (!value || typeof value !== 'string') {
    throw new HttpsError("invalid-argument", `${fieldName} is required and must be a string`);
  }

  // Trim whitespace
  const trimmedValue = value.trim();
  
  if (trimmedValue.length === 0) {
    throw new HttpsError("invalid-argument", `${fieldName} cannot be empty`);
  }

  if (trimmedValue.length > maxLength) {
    throw new HttpsError("invalid-argument", `${fieldName} must be ${maxLength} characters or less`);
  }

  // Username pattern: letters, numbers, underscores only (no spaces, emojis, or special chars)
  const usernamePattern = /^[a-zA-Z0-9_]+$/;
  
  if (!usernamePattern.test(trimmedValue)) {
    throw new HttpsError("invalid-argument", `${fieldName} can only contain letters, numbers, and underscores.`);
  }

  return trimmedValue;
};

// Send friend request cloud function
export const sendFriendRequest = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const RATE_LIMIT_COUNT = 5; // Max 5 friend requests per hour
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated");
    }

    const { data } = request;
    const fromUserId = request.auth.uid;
    
    // Validate and sanitize username input
    const toUsername = validateUsername('username', data.toUsername, 20).toLowerCase();

    const db = admin.firestore();

    // 0. Early validation: Check if sender has a username (before any expensive operations)
    const fromUserPublicProfileRef = db.collection("users").doc(fromUserId).collection("public").doc("profile");
    const fromUserPublicProfileDoc = await fromUserPublicProfileRef.get();
    
    if (!fromUserPublicProfileDoc.exists) {
      throw new HttpsError("not-found", "Sender profile not found");
    }

    const fromUserPublicData = fromUserPublicProfileDoc.data();
    if (!fromUserPublicData || !fromUserPublicData.username || fromUserPublicData.username.trim() === '') {
      throw new HttpsError("failed-precondition", "You must have a username to send friend requests");
    }

      // 1. O(1) check: Find recipient by username using global usernames collection
      const usernameDoc = await db.collection("usernames").doc(toUsername).get();
      
      if (!usernameDoc.exists) {
        throw new HttpsError("not-found", "Username does not exist");
      }

      const usernameData = usernameDoc.data();
      if (!usernameData || !usernameData.userId) {
        throw new HttpsError("internal", "Username data is corrupted");
      }

      const toUserId = usernameData.userId;
      const toUserSchool = usernameData.school;

      // 2. Username and school validation (using early profile read)

      // 3. Validate same school (prevent cross-school friend requests)
      if (toUserSchool !== fromUserPublicData.school) {
        throw new HttpsError("invalid-argument", "You can only send friend requests to users at your school");
      }

      // 4. Prevent self-requests by comparing usernames
      if (fromUserPublicData.username.toLowerCase() === toUsername) {
        throw new HttpsError("invalid-argument", "Cannot send friend request to yourself");
      }

      // 4. Use a transaction for atomic friend operations AND rate limiting
      await db.runTransaction(async (transaction) => {
        // --- ALL READS FIRST ---
        
        // Get rate limit document
        const rateLimitRef = db.collection("rateLimits").doc(fromUserId);
        const rateLimitDoc = await transaction.get(rateLimitRef);
        
        // Get sender's private data for friend system
        const fromUserRef = db.collection("users").doc(fromUserId);
        const fromPrivateDataRef = fromUserRef.collection("private").doc("data");
        const fromPrivateDataDoc = await transaction.get(fromPrivateDataRef);
        if (!fromPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "Sender private data not found");
        }

        const fromPrivateData = fromPrivateDataDoc.data();
        if (!fromPrivateData) {
          throw new HttpsError("internal", "Sender private data is corrupted");
        }

        // Get recipient's private data for friend system
        const toUserRef = db.collection("users").doc(toUserId);
        const toPrivateDataRef = toUserRef.collection("private").doc("data");
        const toPrivateDataDoc = await transaction.get(toPrivateDataRef);
        if (!toPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "Recipient private data not found");
        }

        const toPrivateData = toPrivateDataDoc.data();
        if (!toPrivateData) {
          throw new HttpsError("internal", "Recipient private data is corrupted");
        }

        // --- RATE LIMITING CHECK (after all reads) ---
        const now = admin.firestore.Timestamp.now();
        const cutoffMs = now.toMillis() - RATE_LIMIT_WINDOW_MS;

        const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() : {};
        const actions = rateLimitData?.sendFriendRequest || [];
        
        // Filter out actions older than the window (automatic cleanup)
        const recentActions = actions.filter((timestamp: any) => {
          const timestampMs = timestamp instanceof admin.firestore.Timestamp ? timestamp.toMillis() : timestamp;
          return timestampMs >= cutoffMs;
        });

        if (recentActions.length >= RATE_LIMIT_COUNT) {
          throw new HttpsError("resource-exhausted", "Rate limit exceeded: Maximum 5 friend requests per hour. Please try again later.");
        }

        // 5. Perform all checks (already friends, etc.)
        const fromUserFriends = fromPrivateData.friends || [];
        if (fromUserFriends.includes(toUserId)) {
          throw new HttpsError("already-exists", "You are already friends with this user");
        }

        const fromUserSentRequests = fromPrivateData.sentFriendRequests || [];
        if (fromUserSentRequests.includes(toUserId)) {
          throw new HttpsError("already-exists", "Friend request already sent to this user");
        }

        const fromUserReceivedRequests = fromPrivateData.friendRequests || [];
        if (fromUserReceivedRequests.includes(toUserId)) {
          throw new HttpsError("already-exists", "This user has already sent you a friend request");
        }

        // 6. Update rate limit (atomic with friend request)
        const updatedActions = [...recentActions, now];
        transaction.set(rateLimitRef, { sendFriendRequest: updatedActions }, { merge: true });

        // 7. Update both user private data documents
        transaction.update(fromPrivateDataRef, {
          sentFriendRequests: admin.firestore.FieldValue.arrayUnion(toUserId),
        });
        transaction.update(toPrivateDataRef, {
          friendRequests: admin.firestore.FieldValue.arrayUnion({
            userId: fromUserId,
            username: fromUserPublicData.username
          })
        });
      });

      logger.info(`Friend request sent from ${fromUserId} to ${toUsername}`);
      return { success: true, message: "Friend request sent successfully" };
  }
);

// Accept friend request cloud function
export const acceptFriendRequest = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const RATE_LIMIT_COUNT = 2; // Max 2 acceptances (for testing)
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated");
    }

      const { data } = request;
      const userId = request.auth.uid;
      const fromUserId = data.fromUserId;

      if (!fromUserId) {
        throw new HttpsError("invalid-argument", "From user ID is required");
      }

      // Basic validation (outside transaction)
      if (fromUserId === userId) {
        throw new HttpsError("invalid-argument", "Cannot accept friend request from yourself");
      }

      const db = admin.firestore();

      // Use a transaction for atomic operations
      await db.runTransaction(async (transaction) => {
        // --- ALL READS FIRST ---
        
        // 1. Get current user's private data
        const userRef = db.collection("users").doc(userId);
        const userPrivateDataRef = userRef.collection("private").doc("data");
        const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
        if (!userPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "User private data not found");
        }

        const userPrivateData = userPrivateDataDoc.data();
        if (!userPrivateData) {
          throw new HttpsError("internal", "User private data is corrupted");
        }

        // 2. Get sender's private data
        const fromUserRef = db.collection("users").doc(fromUserId);
        const fromUserPrivateDataRef = fromUserRef.collection("private").doc("data");
        const fromUserPrivateDataDoc = await transaction.get(fromUserPrivateDataRef);
        if (!fromUserPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "Sender's private data not found");
        }

        const fromUserPrivateData = fromUserPrivateDataDoc.data();
        if (!fromUserPrivateData) {
          throw new HttpsError("internal", "Sender's private data is corrupted");
        }

        // 3. Get rate limit document
        const rateLimitRef = db.collection("rateLimits").doc(userId);
        const rateLimitDoc = await transaction.get(rateLimitRef);

        // --- ALL WRITES AFTER READS ---

        // 4. Check rate limit (inside transaction for atomicity)
        const now = admin.firestore.Timestamp.now();
        const rateLimitData = rateLimitDoc.data();
        const recentTimestamps = rateLimitData?.acceptFriendRequest || [];
        const recentTimestampsFiltered = recentTimestamps.filter(
          (timestamp: any) => now.toMillis() - timestamp.toMillis() < RATE_LIMIT_WINDOW_MS
        );

        if (recentTimestampsFiltered.length >= RATE_LIMIT_COUNT) {
          throw new HttpsError("resource-exhausted", "RATE_LIMIT_EXCEEDED: Too many friend request acceptances. Please try again later.");
        }

        // 5. Perform all validation checks
        const userFriendRequests = userPrivateData.friendRequests || [];
        const friendRequestExists = userFriendRequests.some((request: any) => request.userId === fromUserId);
        if (!friendRequestExists) {
          throw new HttpsError("not-found", "Friend request not found");
        }

        const userFriends = userPrivateData.friends || [];
        if (userFriends.includes(fromUserId)) {
          throw new HttpsError("already-exists", "You are already friends with this user");
        }

        const fromUserSentRequests = fromUserPrivateData.sentFriendRequests || [];
        if (!fromUserSentRequests.includes(userId)) {
          throw new HttpsError("failed-precondition", "The sender's data is inconsistent");
        }

        // 6. Update both user private data documents
        const updatedFriendRequests = userFriendRequests.filter((request: any) => request.userId !== fromUserId);
        transaction.update(userPrivateDataRef, {
          friends: admin.firestore.FieldValue.arrayUnion(fromUserId),
          friendRequests: updatedFriendRequests
        });

        transaction.update(fromUserPrivateDataRef, {
          friends: admin.firestore.FieldValue.arrayUnion(userId),
          sentFriendRequests: admin.firestore.FieldValue.arrayRemove(userId),
        });

        // 7. Update rate limit (atomic with friend request acceptance)
        const newTimestamps = [...recentTimestampsFiltered, now];
        transaction.set(rateLimitRef, { acceptFriendRequest: newTimestamps }, { merge: true });
      });

      logger.info(`Friend request accepted by ${userId} from ${fromUserId}`);
      return { success: true, message: "Friend request accepted successfully" };
  }
);

// Reject friend request cloud function
export const rejectFriendRequest = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const REJECT_RATE_LIMIT_COUNT = 2; // Max 2 rejections (for testing)
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    // 1. Authentication Check
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to reject friend request.");
    }

      const { data } = request;
      const userId = request.auth.uid;
      const fromUserId = data.fromUserId;

      // 2. Input Validation
      if (!fromUserId) {
        throw new HttpsError("invalid-argument", "From user ID is required.");
      }

      const db = admin.firestore();

      // 3. Begin Atomic Transaction
      await db.runTransaction(async (transaction) => {
        // Fetch user private data documents within the transaction
        const userRef = db.collection("users").doc(userId);
        const userPrivateDataRef = userRef.collection("private").doc("data");
        const fromUserRef = db.collection("users").doc(fromUserId);
        const fromUserPrivateDataRef = fromUserRef.collection("private").doc("data");

        const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
        const fromUserPrivateDataDoc = await transaction.get(fromUserPrivateDataRef);

        // 4. Document Existence Checks
        if (!userPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "User private data not found.");
        }
        if (!fromUserPrivateDataDoc.exists) {
          throw new HttpsError("not-found", "Sender's private data not found. Cannot reject request.");
        }

        const userPrivateData = userPrivateDataDoc.data();
        const fromUserPrivateData = fromUserPrivateDataDoc.data();

        if (!userPrivateData) {
          throw new HttpsError("internal", "User private data is corrupted.");
        }
        if (!fromUserPrivateData) {
          throw new HttpsError("internal", "Sender's private data is corrupted.");
        }

        // Rate Limiting is checked inside the transaction after getting user data.
        const isRateLimited = await checkRateLimit(
          transaction,
          userId,
          "rejectFriendRequest",
          REJECT_RATE_LIMIT_COUNT,
          RATE_LIMIT_WINDOW_MS
        );
        if (isRateLimited) {
          throw new HttpsError("resource-exhausted", "Too many friend requests rejected. Please try again later.");
        }

        // 5. Logic & State Validation
        const userFriendRequests = userPrivateData.friendRequests || [];
        const hasRequest = userFriendRequests.some((request: any) => request.userId === fromUserId);
        if (!hasRequest) {
          throw new HttpsError("not-found", "Friend request not found.");
        }

        const hasSent = (fromUserPrivateData.sentFriendRequests || []).includes(userId);
        if (!hasSent) {
          throw new HttpsError("failed-precondition", "Inconsistent data: sender's sentFriendRequests array is missing the recipient's ID.");
        }

        // 6. Perform the Atomic Updates
        const updatedFriendRequests = userFriendRequests.filter((request: any) => request.userId !== fromUserId);
        transaction.update(userPrivateDataRef, {
          friendRequests: updatedFriendRequests
        });

        transaction.update(fromUserPrivateDataRef, {
          sentFriendRequests: admin.firestore.FieldValue.arrayRemove(userId),
        });
      });

      logger.info(
        `Friend request rejected by ${userId} from ${fromUserId}`
      );

      return {
        success: true,
        message: "Friend request rejected successfully",
      };
  }
);
