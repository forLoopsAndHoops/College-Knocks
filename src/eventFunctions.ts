/**
 * Event System Cloud Functions
 * Handles event creation and interactions (likes)
 */

import * as admin from "firebase-admin";
import {onCall, HttpsError} from "firebase-functions/v2/https";
import {logger} from "firebase-functions";
import {getStorage} from "firebase-admin/storage";
import sharp from "sharp";
import {fileTypeFromBuffer} from "file-type";
import {v4 as uuidv4} from "uuid";
import { Timestamp, FieldValue } from "firebase-admin/firestore";

// Get Firebase Admin SDK instances
const db = admin.firestore();
const bucket = getStorage().bucket();

// Helper function to check and update the rate limit.
// This is passed the transaction object to ensure atomicity.
const checkRateLimit = async (transaction: any, userId: string, actionType: string, count: number, windowMs: number) => {
  const rateLimitRef = db.collection('rateLimits').doc(userId);
  const now = Timestamp.now();
  const cutoffMs = now.toMillis() - windowMs;

  const rateLimitDoc = await transaction.get(rateLimitRef);
  const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() : {};

  const actions = rateLimitData[actionType] || [];
  
  // Filter out actions older than the window
  const recentActions = actions.filter((timestamp: any) => {
    // Handle both Firestore Timestamps and legacy millisecond numbers
    const timestampMs = timestamp instanceof Timestamp ? timestamp.toMillis() : timestamp;
    return timestampMs >= cutoffMs;
  });

  if (recentActions.length >= count) {
    // We are rate limited
    return true;
  }

  // Not rate limited, add a new server timestamp
  const updatedActions = [...recentActions, now];

  // Update the rate limit document within the transaction
  transaction.set(rateLimitRef, { [actionType]: updatedActions }, { merge: true });

  return false;
};

// TypeScript interfaces for better type safety

interface UserData {
  username: string;
  school: string;
  profilePic?: string;
}

interface ValidationResult {
  userId: string;
  userData: UserData;
  userSchool: string;
  eventTime: admin.firestore.Timestamp;
}

// Validation utility for text fields
const validateTextField = (fieldName: string, value: string, maxLength: number): string => {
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

  // Allow letters, numbers, spaces, common punctuation, and emojis
  const safeCharacterPattern = /^[\p{L}\p{N}\s\p{P}\p{Emoji}]+$/u;
  
  if (!safeCharacterPattern.test(trimmedValue)) {
    throw new HttpsError("invalid-argument", `${fieldName} contains invalid characters.`);
  }

  return trimmedValue;
};

// Validation constants (local to cloud functions for security)
const VALIDATION_LIMITS = {
  title: 20,
  description: 150,
  publicLocation: 30,
  hostNotes: 100,
  rsvpDetails: 150,
  exactLocation: 30,
};

// Helper function to validate common event request requirements
const validateEventRequest = async (request: any, requiredFields: string[]): Promise<ValidationResult> => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to create an event");
    }

    const {data} = request;
    const userId = request.auth.uid;

    // Get user's school from their profile (new three-tier structure)
    const userPublicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
    const userPublicProfileDoc = await userPublicProfileRef.get();
    
    if (!userPublicProfileDoc.exists) {
      throw new HttpsError("not-found", "User profile not found. Please complete your profile setup.");
    }

    const userPublicData = userPublicProfileDoc.data() as any;
    const userSchool = userPublicData.school;

    if (!userSchool) {
      throw new HttpsError("failed-precondition", "User must have a school set to create events");
    }

    // Rate limiting will be handled within the transaction in createEventHandler

    // Ensure user has a username
    if (!userPublicData.username) {
      throw new HttpsError("failed-precondition", "User must have a username set to create events");
    }

    // Validate required fields
    for (const field of requiredFields) {
      if (!data[field]) {
        throw new HttpsError("invalid-argument", `Missing required field: ${field}`);
      }
    }

    // Validate event type
    const validEventTypes = [
      "Greek Life", "Dorm Party", "Party", "Chill Sesh", "On-campus Club",
      "Fundraiser", "Misc", "Live Music", "Food",
    ];
    if (!validEventTypes.includes(data.type)) {
      throw new HttpsError("invalid-argument", "Invalid event type");
    }

    // Convert and validate event time
    let eventTime;
    try {
      logger.info('Validating event time:', { eventTime: data.eventTime, type: typeof data.eventTime });
      
      if (!data.eventTime) {
        throw new HttpsError("invalid-argument", "Event time is required");
      }
      
      // Ensure we have a valid date string
      if (typeof data.eventTime !== 'string') {
        throw new HttpsError("invalid-argument", "Event time must be a string");
      }
      
      const proposedTime = new Date(data.eventTime);
      
      // Check if the date is valid
      if (isNaN(proposedTime.getTime())) {
        throw new HttpsError("invalid-argument", "Invalid date format provided");
      }
      
      const now = new Date();
      const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const twoWeeksFromNow = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
      
      if (proposedTime < twentyFourHoursAgo) {
        throw new HttpsError("invalid-argument", "Event time cannot be more than 24 hours in the past");
      }
      
      if (proposedTime > twoWeeksFromNow) {
        throw new HttpsError("invalid-argument", "Event time cannot be more than 2 weeks in the future");
      }
      
      // Strip milliseconds and create Firestore timestamp from the valid date
      proposedTime.setMilliseconds(0); // Remove milliseconds to avoid conversion issues
      eventTime = admin.firestore.Timestamp.fromDate(proposedTime);
      
      logger.info('Event time validated successfully:', { 
        originalTime: data.eventTime,
        parsedTime: proposedTime.toISOString(),
        firestoreTime: eventTime.toDate().toISOString()
      });
    } catch (dateError: unknown) {
      logger.error("Error converting or validating event time:", dateError);
      if (dateError instanceof HttpsError) {
        throw dateError;
      }
      const errorMessage = dateError instanceof Error ? dateError.message : "Invalid date format provided";
      throw new HttpsError("invalid-argument", errorMessage);
    }

    return {
      userId,
      userData: userPublicData,
      userSchool,
      eventTime,
    };
  } catch (error: unknown) {
    // Log the detailed error for debugging
    logger.error("Error in validateEventRequest:", error);
    
    // If it's already an HttpsError, re-throw it
    if (error instanceof HttpsError) {
      throw error;
    }
    
    // For other errors, convert to HttpsError
    if (error instanceof Error) {
      throw new HttpsError("internal", `Event validation failed: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Event validation failed: ${String(error)}`);
    }
  }
};

// Helper function to process and upload event photos
const processEventPhoto = async (
  userId: string,
  userSchool: string,
  eventId: string,
  photoData: string // Base64 encoded image
): Promise<{ tempPath: string; finalPath: string }> => {
  try {
    // Validate photo data
    const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
    const imageBuffer = Buffer.from(photoData, "base64");
    
    if (imageBuffer.length > MAX_SIZE_BYTES) {
      throw new HttpsError("resource-exhausted", "Photo must be less than 10MB");
    }

    // Validate file type
    const fileInfo = await fileTypeFromBuffer(imageBuffer);
    if (!fileInfo || (fileInfo.mime !== "image/jpeg" && fileInfo.mime !== "image/png")) {
      throw new HttpsError("invalid-argument", "Photo must be JPEG or PNG format");
    }

    // Optimize image for events (4:3 aspect ratio - slightly oblong)
    const optimizedBuffer = await sharp(imageBuffer)
      .resize(1200, 900, { 
        fit: "cover", 
        position: "center",
        withoutEnlargement: true 
      })
      .jpeg({ quality: 85 })
      .toBuffer();

    // Generate paths
    const tempPath = `temp/events/${userId}/${uuidv4()}.jpg`;
    const finalPath = `events/${eventId}/photos/${uuidv4()}.jpg`;
    
    // Upload to temporary location first
    const tempFile = bucket.file(tempPath);
    await tempFile.save(optimizedBuffer, {
      contentType: "image/jpeg",
      metadata: {
        custom: {
          ownerId: userId,
          eventId: eventId,
          school: userSchool,
          timestamp: Date.now().toString(),
          isTemp: "true", // Mark as temporary
        },
      },
    });

    logger.info(`Event photo uploaded to temp location: ${tempPath}`);
    return { tempPath, finalPath };
  } catch (error: unknown) {
    logger.error("Error processing event photo:", error);
    
    if (error instanceof HttpsError) {
      throw error;
    }
    
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to process event photo: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to process event photo: ${String(error)}`);
    }
  }
};

// Helper function to move photo from temp to final location
const movePhotoToFinalLocation = async (tempPath: string, finalPath: string): Promise<void> => {
  try {
    const tempFile = bucket.file(tempPath);
    const finalFile = bucket.file(finalPath);
    
    // Copy to final location
    await tempFile.copy(finalFile);
    
    // Delete temp file
    await tempFile.delete();
    
    logger.info(`Photo moved from ${tempPath} to ${finalPath}`);
  } catch (error: unknown) {
    logger.error("Error moving photo to final location:", error);
    // Don't throw here - we don't want to fail the entire operation
    // The temp file will be cleaned up by the cleanup function
  }
};

// Helper function to cleanup temp photo if Firestore write fails
const cleanupTempPhoto = async (tempPath: string): Promise<void> => {
  try {
    const tempFile = bucket.file(tempPath);
    await tempFile.delete();
    logger.info(`Cleaned up temp photo: ${tempPath}`);
  } catch (error: unknown) {
    logger.error("Error cleaning up temp photo:", error);
    // Don't throw - this is cleanup, not critical
  }
};

// Unified event creation handler
const createEventHandler = async (request: any) => {
  try {
    const {data} = request;
    
    // Log request data without photo for debugging
    logger.info('Event creation request received:', {
      title: data.title,
      description: data.description,
      type: data.type,
      exclusivity: data.exclusivity,
      location: data.location,
      hasPhoto: !!data.photo,
      photoLength: data.photo ? data.photo.length : 0
    });
    
    // Validate exclusivity type
    if (!data.exclusivity || !['Open Invite', 'At the Door', 'On the List'].includes(data.exclusivity)) {
      throw new HttpsError("invalid-argument", "Invalid exclusivity type. Must be 'Open Invite', 'At the Door', or 'On the List'");
    }
    
    // Use helper function for common validation (require title, description, type, location, eventTime)
    const validationResult = await validateEventRequest(request, ['title', 'description', 'type', 'location', 'eventTime']);
    const {userId, userSchool, eventTime, userData} = validationResult;

    // Validate and sanitize text fields
    const validatedTitle = validateTextField('title', data.title, VALIDATION_LIMITS.title);
    const validatedDescription = validateTextField('description', data.description, VALIDATION_LIMITS.description);
    const validatedLocation = validateTextField('location', data.location, VALIDATION_LIMITS.publicLocation);
    
    // Event time is already validated and converted in validateEventRequest
    logger.info('Event time validated successfully:', { 
      originalTime: data.eventTime,
      firestoreTime: eventTime.toDate().toISOString()
    });

    // Extract calendar date for public display
    const calendarDate = eventTime.toDate().toISOString().split('T')[0]; // "2024-01-15"

    // Validate additional exclusive event fields if provided (for non-Open Invite events)
    let validatedRsvpDetails = "";

    if (data.exclusivity !== 'Open Invite') {
      if (data.rsvpDetails) {
        validatedRsvpDetails = validateTextField('rsvpDetails', data.rsvpDetails, VALIDATION_LIMITS.rsvpDetails);
      }
    }

    // Create the event document reference
    const eventRef = db.collection("schools").doc(userSchool).collection("events").doc();
    const eventId = eventRef.id;

    // Process photo if provided (upload to temp location first)
    let photoData: { tempPath: string; finalPath: string } | null = null;
    if (data.photo && typeof data.photo === 'string') {
      photoData = await processEventPhoto(userId, userSchool, eventId, data.photo);
    }

    // Create public info (structure varies by event type)
    const publicInfo = {
      title: validatedTitle,
      description: validatedDescription,
      type: data.type,
      exclusivity: data.exclusivity,
      // Only show location in public if it's meant to be public (or if Open Invite)
      publicLocation: data.exclusivity === 'Open Invite' || data.visibilitySettings?.showLocationPublic === true ? validatedLocation : null,
      // Only show time in public if it's meant to be public (or if Open Invite)
      eventTime: data.exclusivity === 'Open Invite' || data.visibilitySettings?.showTimePublic === true ? eventTime : null,
      createdBy: userId, // Add createdBy to public info
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      
      // Host information (fetched server-side for security and consistency)
      hostUsername: userData.username,
      hostProfilePic: userData.profilePic || null,
      
      // Optional public fields
      publicAcceptedCount: null, // Will be set by host later
      totalLikes: 0,
      photo: photoData ? photoData.finalPath : null, // Store final file path
      coHosts: [], // Co-hosts array moved to public info
      coHostCount: 0, // Track number of co-hosts
    };

    try {
      // Use a transaction to perform atomic writes with rate limiting
      await db.runTransaction(async (transaction) => {
        // Check rate limit within the transaction
        const ACTION_TYPE = "createEvent";
        const RATE_LIMIT_COUNT = 5;
        const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

        const isRateLimited = await checkRateLimit(transaction, userId, ACTION_TYPE, RATE_LIMIT_COUNT, RATE_LIMIT_WINDOW_MS);
        if (isRateLimited) {
          throw new HttpsError("resource-exhausted", `Rate limit exceeded. You can create a maximum of ${RATE_LIMIT_COUNT} events per 24 hours.`);
        }

        // Stage the main event document creation
        transaction.set(eventRef, {
          createdAt: FieldValue.serverTimestamp(),
          lastUpdated: FieldValue.serverTimestamp(),
          createdBy: userId, // Add createdBy to main document for efficient querying
          title: validatedTitle, // Add title to main document for efficient querying
          calendarDate: calendarDate, // Add calendar date to main document
          isDeleted: false // Explicitly set isDeleted to false for new events
        });

        // Stage the public info subcollection creation
        transaction.set(eventRef.collection('public').doc('info'), publicInfo);

        // For exclusive events, also create attending and host info subcollections
        if (data.exclusivity !== 'Open Invite') {
          const attendingInfo = {
            exactLocation: !data.visibilitySettings?.showLocationPublic ? validatedLocation : null,
            // Store private time in attending info if it's not public
            eventTime: !data.visibilitySettings?.showTimePublic ? eventTime : null,
            rsvpDetails: validatedRsvpDetails,
            acceptedGuests: [], // Will be populated when knocks are accepted
          };

          const hostInfo = {
            pendingKnockIds: [], // Only pending knock IDs (for processing)
            acceptedKnockIds: [], // Knock IDs (not user IDs)
            waitlistedKnockIds: [], // Knock IDs (not user IDs)
            rejectedKnockIds: [], // Knock IDs (not user IDs)
            acceptedCount: 0, // Count of knocks (not users)
            pendingCount: 0,
            rejectedCount: 0,
            waitlistedCount: 0,
            knockerIDs: [], // All user IDs who have ever knocked (for duplicate prevention)
            visibilitySettings: {
              showTimePublic: data.visibilitySettings?.showTimePublic || false,
              showAcceptedCountPublic: data.visibilitySettings?.showAcceptedCountPublic || false,
              showLocationPublic: data.visibilitySettings?.showLocationPublic || false,
            },
          };

          transaction.set(eventRef.collection('attending').doc('info'), attendingInfo);
          transaction.set(eventRef.collection('host').doc('info'), hostInfo);
        }
      });

      // If Firestore write succeeds, move photo to final location
      if (photoData) {
        await movePhotoToFinalLocation(photoData.tempPath, photoData.finalPath);
        
        // Photo file path is already stored in publicInfo.photo
        // Client will use getDownloadURL() to fetch the URL when needed
        logger.info(`Event photo stored at path: ${photoData.finalPath}`);
      }
    } catch (firestoreError) {
      // If Firestore write fails, cleanup temp photo
      if (photoData) {
        await cleanupTempPhoto(photoData.tempPath);
      }
      throw firestoreError; // Re-throw the original error
    }

    logger.info(
      `${data.exclusivity} event created successfully with ID: ${eventId} by user: ${userId} ` +
      `in school: ${userSchool}`
    );

    return {
      success: true,
      eventId: eventId,
      message: `${data.exclusivity} event created successfully`,
    };
  } catch (error: unknown) {
    logger.error("Error creating event:", error);
    
    // If it's already an HttpsError, re-throw it
    if (error instanceof HttpsError) {
      throw error;
    }
    
    // For other errors, convert to HttpsError
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to create event: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to create event: ${String(error)}`);
    }
  }
};

// Unified Event Creation - Handles both Open Invite and Exclusive events
export const createEvent = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 30,
  enforceAppCheck: true
}, createEventHandler);









