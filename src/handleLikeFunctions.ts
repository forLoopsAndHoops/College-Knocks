/**
 * Handle Like Functions Cloud Functions
 * Handles event like/unlike operations with proper rate limiting and validation
 */

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";

// Get Firebase Admin SDK instances
const db = admin.firestore();

// Rate limit configuration
const LIKE_RATE_LIMIT = {
  MAX_LIKES_PER_24H: 20,
  WINDOW_HOURS: 24
};

/**
 * Like an event - only allows liking if event is not already liked
 */
export const likeEvent = onCall({ maxInstances: 10 }, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to like events");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId) {
      throw new HttpsError("invalid-argument", "Event ID is required");
    }

    if (!data.userSchool) {
      throw new HttpsError("invalid-argument", "User school is required");
    }

    const eventId = data.eventId;
    const userSchool = data.userSchool;

    // Use a transaction to ensure data consistency
    const result = await db.runTransaction(async (transaction) => {
      // Get all required documents
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId).collection("public").doc("info");
      const userPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");
      const rateLimitRef = db.collection("rateLimits").doc(userId);

      // Read all documents
      const [eventDoc, userPrivateDoc, rateLimitDoc] = await Promise.all([
        transaction.get(eventRef),
        transaction.get(userPrivateRef),
        transaction.get(rateLimitRef)
      ]);

      // Validate event exists
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (!eventData) {
        throw new HttpsError("internal", "Event data not found");
      }

      // Get user's liked events
      const userPrivateData = userPrivateDoc.exists ? userPrivateDoc.data() : { likedEvents: [] };
      const likedEvents = userPrivateData?.likedEvents || [];

      // Check if user has already liked this event
      if (likedEvents.includes(eventId)) {
        throw new HttpsError("already-exists", "Event is already liked by this user");
      }

      // Check rate limit
      const now = admin.firestore.Timestamp.now();
      const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() || {} : {};
      const likeTimestamps = rateLimitData.likes || [];
      
      // Filter out timestamps older than 24 hours
      const recentLikes = likeTimestamps.filter((timestamp: any) => {
        const timestampDate = timestamp instanceof admin.firestore.Timestamp ? timestamp : admin.firestore.Timestamp.fromDate(new Date(timestamp));
        return now.toMillis() - timestampDate.toMillis() < (LIKE_RATE_LIMIT.WINDOW_HOURS * 60 * 60 * 1000);
      });
      
      // Check if user has exceeded the rate limit
      if (recentLikes.length >= LIKE_RATE_LIMIT.MAX_LIKES_PER_24H) {
        throw new HttpsError("resource-exhausted", `Rate limit exceeded: Maximum ${LIKE_RATE_LIMIT.MAX_LIKES_PER_24H} likes per ${LIKE_RATE_LIMIT.WINDOW_HOURS} hours`);
      }
      
      // Add current timestamp to the likes array
      const updatedLikes = [...recentLikes, now];
      transaction.set(rateLimitRef, {
        likes: updatedLikes
      }, { merge: true });

      // Update user's likedEvents array
      const newLikedEvents = [...likedEvents, eventId];
      transaction.set(userPrivateRef, {
        likedEvents: newLikedEvents
      }, { merge: true });

      // Update event's totalLikes counter
      const currentLikes = eventData.totalLikes || 0;
      transaction.update(eventRef, {
        totalLikes: currentLikes + 1
      });

      return {
        success: true,
        message: "Event liked successfully",
        isLiked: true,
        newLikeCount: currentLikes + 1
      };
    });

    logger.info(`Event ${eventId} liked by user ${userId}`);
    return result;

  } catch (error) {
    logger.error("Error liking event:", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Failed to like event");
  }
});

/**
 * Unlike an event - only allows unliking if event is already liked
 */
export const unlikeEvent = onCall({ maxInstances: 10 }, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to unlike events");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId) {
      throw new HttpsError("invalid-argument", "Event ID is required");
    }

    if (!data.userSchool) {
      throw new HttpsError("invalid-argument", "User school is required");
    }

    const eventId = data.eventId;
    const userSchool = data.userSchool;

    // Use a transaction to ensure data consistency
    const result = await db.runTransaction(async (transaction) => {
      // Get all required documents
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId).collection("public").doc("info");
      const userPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");

      // Read documents
      const [eventDoc, userPrivateDoc] = await Promise.all([
        transaction.get(eventRef),
        transaction.get(userPrivateRef)
      ]);

      // Validate event exists
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (!eventData) {
        throw new HttpsError("internal", "Event data not found");
      }

      // Get user's liked events
      const userPrivateData = userPrivateDoc.exists ? userPrivateDoc.data() : { likedEvents: [] };
      const likedEvents = userPrivateData?.likedEvents || [];

      // Check if user has liked this event
      if (!likedEvents.includes(eventId)) {
        throw new HttpsError("failed-precondition", "Event is not liked by this user");
      }

      // Update user's likedEvents array (remove the event)
      const newLikedEvents = likedEvents.filter((id: string) => id !== eventId);
      transaction.set(userPrivateRef, {
        likedEvents: newLikedEvents
      }, { merge: true });

      // Update event's totalLikes counter
      const currentLikes = eventData.totalLikes || 0;
      const newLikeCount = Math.max(0, currentLikes - 1); // Prevent negative likes
      transaction.update(eventRef, {
        totalLikes: newLikeCount
      });

      return {
        success: true,
        message: "Event unliked successfully",
        isLiked: false,
        newLikeCount: newLikeCount
      };
    });

    logger.info(`Event ${eventId} unliked by user ${userId}`);
    return result;

  } catch (error) {
    logger.error("Error unliking event:", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Failed to unlike event");
  }
});
