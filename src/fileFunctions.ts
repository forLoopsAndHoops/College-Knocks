/**
 * Cloud Functions for File Management
 * Includes functions for uploading and deleting user and event photos.
 */

import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { getFirestore, Timestamp, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { inspect } from "util";
import sharp from "sharp";
import { fileTypeFromBuffer } from "file-type";
import { v4 as uuidv4 } from "uuid";
import { logger } from "firebase-functions";

// Get Firebase Admin SDK instances (app already initialized elsewhere)
const db = getFirestore();
const bucket = getStorage().bucket();

// Helper function to check and update the rate limit.
// This is now passed the transaction object to ensure atomicity.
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

// The function code is omitted for brevity since it's already provided.

// Main callable function
export const uploadProfilePicture = onCall({
  maxInstances: 3,
  memory: "256MiB",
  timeoutSeconds: 30,
  enforceAppCheck: true
}, async (request) => {
  const ACTION_TYPE = "uploadProfilePicture";
  const RATE_LIMIT_COUNT = 5;
  const RATE_LIMIT_WINDOW_MS = 3600000;

  logger.info("=== uploadProfilePicture function called ===");
  logger.info(`Request data keys: ${Object.keys(request.data || {}).join(', ')}`);

  // --- AUTHENTICATION & INPUT VALIDATION ---
  if (!request.auth) {
    logger.error("No authentication found in request");
    throw new HttpsError("unauthenticated", "User must be authenticated to upload a profile picture.");
  }
    const userId = request.auth.uid;
    logger.info(`User ID: ${userId}`);
    
    const { imageData } = request.data as { imageData: string };
    logger.info(`Image data received: ${imageData ? 'Yes' : 'No'}, length: ${imageData?.length || 0}`);

    if (!imageData || typeof imageData !== "string") {
      logger.error("Invalid image data provided", { hasImageData: !!imageData, type: typeof imageData });
      throw new HttpsError("invalid-argument", "Invalid image data provided.");
    }

    const MAX_SIZE_BYTES = 10 * 1024 * 1024;
    const imageBuffer = Buffer.from(imageData, "base64");
    if (imageBuffer.length > MAX_SIZE_BYTES) {
      throw new HttpsError("resource-exhausted", "File size must be less than 10MB.");
    }

    const fileInfo = await fileTypeFromBuffer(imageBuffer);

    if (!fileInfo || (fileInfo.mime !== "image/jpeg" && fileInfo.mime !== "image/png")) {
      throw new HttpsError("invalid-argument", "Invalid file type. Only JPEG and PNG are allowed.");
    }

    // --- IMAGE RESIZING & OPTIMIZATION ---
    // Use Sharp to resize the image to a smaller, more web-friendly size
    const optimizedBuffer = await sharp(imageBuffer)
      .resize(800, 800, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 80 })
      .toBuffer();

    // --- ATOMIC OPERATION ---
    // Perform all operations inside a single transaction for true atomicity
    let oldProfilePicPath: string | undefined;
    let newProfilePicPath: string | undefined;

    await db.runTransaction(async (transaction) => {
      // Get the public profile from the simple user structure
      const publicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const publicProfileDoc = await transaction.get(publicProfileRef);

      if (!publicProfileDoc.exists) {
        throw new HttpsError("not-found", "User public profile not found.");
      }

      const publicProfileData = publicProfileDoc.data();
      if (!publicProfileData) {
        throw new HttpsError("not-found", "User public profile data is corrupted.");
      }

      oldProfilePicPath = publicProfileData.profilePic;

      // Check rate limit within the transaction.
      const isRateLimited = await checkRateLimit(transaction, userId, ACTION_TYPE, RATE_LIMIT_COUNT, RATE_LIMIT_WINDOW_MS);
      if (isRateLimited) {
        throw new HttpsError("resource-exhausted", `Rate limit exceeded. You can upload a maximum of ${RATE_LIMIT_COUNT} profile pictures per hour.`);
      }

      // Generate the new file path and upload to Firebase Storage
      newProfilePicPath = `users/${userId}/profilePics/${uuidv4()}.jpg`;
      const file = bucket.file(newProfilePicPath);
      
      // Upload the optimized image to Firebase Storage
      await file.save(optimizedBuffer, {
        contentType: "image/jpeg",
        metadata: {
          custom: {
            ownerId: userId,
            timestamp: Date.now().toString(),
          },
        },
      });

      // Update the user's public profile with the file path only.
      // Client will use getDownloadURL() to get the URL when needed.
      const updateData = {
        profilePic: newProfilePicPath, // File path for easy deletion
        updatedAt: FieldValue.serverTimestamp(),
      };

      transaction.update(publicProfileRef, updateData);
    });

    // --- FILE DELETION (AFTER a successful transaction) ---
    // Delete the old profile picture to save space.
    if (oldProfilePicPath) {
      try {
        await bucket.file(oldProfilePicPath).delete();
      } catch (error) {
        // Log the error but don't re-throw, as this is not a critical failure.
        console.error("Failed to delete old profile picture:", inspect(error));
      }
    }

    // Return the file path to the client.
    return {
      success: true,
      message: "Profile picture uploaded successfully",
      profilePicPath: newProfilePicPath,
    };
  });

export const uploadThreeUserPhotos = onCall({
  maxInstances: 3,
  memory: "256MiB",
  timeoutSeconds: 45,
  enforceAppCheck: true
}, async (request) => {
  const ACTION_TYPE = 'uploadThreeUserPhotos';
  const RATE_LIMIT_COUNT = 3; // Max 3 upload sessions
  const RATE_LIMIT_WINDOW_MS = 3600000; // 60 minutes
  const REQUIRED_PHOTOS = 3; // Exactly 3 photos required

  // --- AUTHENTICATION & INPUT VALIDATION ---
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated to upload photos.");
  }
    const userId = request.auth.uid;
    const { imageDataArray } = request.data as { imageDataArray: string[] };

    if (!imageDataArray || !Array.isArray(imageDataArray) || imageDataArray.length !== REQUIRED_PHOTOS) {
      throw new HttpsError("invalid-argument", `Exactly ${REQUIRED_PHOTOS} photos are required.`);
    }

    const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB per photo
    const imageBuffers: Buffer[] = [];
    const fileTypes: any[] = [];

    for (let i = 0; i < imageDataArray.length; i++) {
      const imageData = imageDataArray[i];
      if (!imageData || typeof imageData !== 'string') {
        throw new HttpsError("invalid-argument", `Invalid image data for photo ${i + 1}.`);
      }

      const imageBuffer = Buffer.from(imageData, 'base64');
      if (imageBuffer.length > MAX_SIZE_BYTES) {
        throw new HttpsError("resource-exhausted", `Photo ${i + 1} must be less than 10MB.`);
      }

      const fileInfo = await fileTypeFromBuffer(imageBuffer);
      if (!fileInfo || (fileInfo.mime !== 'image/jpeg' && fileInfo.mime !== 'image/png')) {
        throw new HttpsError("invalid-argument", `Photo ${i + 1} must be JPEG or PNG format.`);
      }

      imageBuffers.push(imageBuffer);
      fileTypes.push(fileInfo);
    }

    // --- IMAGE RESIZING & OPTIMIZATION ---
    // Use Sharp to resize and optimize all images
    const optimizedBuffers: Buffer[] = [];
    for (let i = 0; i < imageBuffers.length; i++) {
      const optimizedBuffer = await sharp(imageBuffers[i])
          .resize(800, 800, {
              fit: 'inside', // Resizes to fit within these dimensions while maintaining aspect ratio
              withoutEnlargement: true, // Prevents upscaling of smaller images
          })
          .jpeg({ quality: 80 }) // Compress as a JPEG with 80% quality
          .toBuffer();
      optimizedBuffers.push(optimizedBuffer);
    }

    // --- ATOMIC RATE LIMITING & DATABASE UPDATE ---
    let oldPhotoPaths: string[] = [];
    let uploadedFilePaths: string[] = [];
    
    await db.runTransaction(async (transaction) => {
      // Get the public profile from the simple user structure
      const publicProfileRef = db.collection('users').doc(userId).collection('public').doc('profile');
      const publicProfileDoc = await transaction.get(publicProfileRef);
      
      if (!publicProfileDoc.exists) {
        throw new HttpsError("not-found", "User public profile not found.");
      }

      const publicProfileData = publicProfileDoc.data();
      if (!publicProfileData) {
        throw new HttpsError("not-found", "User public profile data is corrupted.");
      }

      oldPhotoPaths = publicProfileData.photoPaths || [];

      // Use the new simplified helper function with rate limiting
      const isRateLimited = await checkRateLimit(transaction, userId, ACTION_TYPE, RATE_LIMIT_COUNT, RATE_LIMIT_WINDOW_MS);

      if (isRateLimited) {
        throw new HttpsError("resource-exhausted", `Rate limit exceeded. You can upload photos a maximum of ${RATE_LIMIT_COUNT} times per hour.`);
      }

      // Generate file paths
      for (let i = 0; i < optimizedBuffers.length; i++) {
        // Always use .jpg extension since we're converting to JPEG
        const fileName = `users/${userId}/userPhotos/${uuidv4()}.jpg`;
        uploadedFilePaths.push(fileName);
      }

      // Upload files to Storage INSIDE the transaction (like uploadProfilePicture)
      for (let i = 0; i < optimizedBuffers.length; i++) {
        const optimizedBuffer = optimizedBuffers[i];
        const fileName = uploadedFilePaths[i];
        
        const file = bucket.file(fileName);
        await file.save(optimizedBuffer, {
          contentType: 'image/jpeg', // Always JPEG after optimization
          metadata: {
            custom: {
              ownerId: userId,
              timestamp: Date.now().toString(),
              photoIndex: i.toString(),
            },
          },
        });
      }

      // Update the user's public profile AFTER files are uploaded
      const updateData = {
        photoPaths: uploadedFilePaths, // File paths for easy deletion
        updatedAt: FieldValue.serverTimestamp(),
      };
      
      transaction.update(publicProfileRef, updateData);
    });

    // --- File Deletion (OUTSIDE the transaction) ---
    for (const oldPhotoPath of oldPhotoPaths) {
      try {
        await bucket.file(oldPhotoPath).delete();
        console.log(`Successfully deleted old photo: ${oldPhotoPath}`);
      } catch (error) {
        console.error("Failed to delete old photo:", inspect(error));
      }
    }

    return {
      success: true,
      message: "Three user photos uploaded successfully",
      photoPaths: uploadedFilePaths,
    };
  });

export const deleteAllUserPhotos = onCall({
  maxInstances: 2,
  memory: "128MiB",
  timeoutSeconds: 20,
  enforceAppCheck: true
}, async (request) => {
  const ACTION_TYPE = 'deleteAllUserPhotos';
  const RATE_LIMIT_COUNT = 5; // Max 5 delete operations
  const RATE_LIMIT_WINDOW_MS = 3600000; // 60 minutes

  // --- AUTHENTICATION & INPUT VALIDATION ---
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated to delete photos.");
  }
    const userId = request.auth.uid;

    // --- ATOMIC RATE LIMITING & DATABASE UPDATE ---
    let photoPathsToDelete: string[] = [];
    
    await db.runTransaction(async (transaction) => {
      // Get the public profile from the simple user structure
      const publicProfileRef = db.collection('users').doc(userId).collection('public').doc('profile');
      const publicProfileDoc = await transaction.get(publicProfileRef);

      if (!publicProfileDoc.exists) {
        throw new HttpsError("not-found", "User public profile not found.");
      }

      const publicProfileData = publicProfileDoc.data();
      if (!publicProfileData) {
        throw new HttpsError("not-found", "User public profile data is corrupted.");
      }

      photoPathsToDelete = publicProfileData.photoPaths || [];

      // Use the new simplified helper function with rate limiting
      const isRateLimited = await checkRateLimit(transaction, userId, ACTION_TYPE, RATE_LIMIT_COUNT, RATE_LIMIT_WINDOW_MS);

      if (isRateLimited) {
        throw new HttpsError("resource-exhausted", `Rate limit exceeded. You can delete photos a maximum of ${RATE_LIMIT_COUNT} times per hour.`);
      }

      // Update the user's public profile
      const updateData = {
        photoPaths: [], // Clear file paths
        updatedAt: FieldValue.serverTimestamp(),
      };
      
      transaction.update(publicProfileRef, updateData);
    });

    // --- File Deletion (OUTSIDE the transaction) ---
    let deletedCount = 0;
    let errorCount = 0;
    
    for (const photoPath of photoPathsToDelete) {
      try {
        await bucket.file(photoPath).delete();
        console.log(`Successfully deleted photo: ${photoPath}`);
        deletedCount++;
      } catch (error) {
        console.error("Failed to delete photo:", inspect(error));
        errorCount++;
      }
    }

    return {
      success: true,
      message: `Successfully deleted ${deletedCount} photos${errorCount > 0 ? ` (${errorCount} failed)` : ''}`,
      deletedCount,
      errorCount,
      totalPhotos: photoPathsToDelete.length,
    };
  });



// Scheduled cleanup for orphaned temporary event photos
// Runs every 2 weeks to clean up any temp files that slipped through
export const scheduledCleanupTempPhotos = onSchedule({
  schedule: "0 0 */14 * *", // Every 14 days at midnight
  timeZone: "America/New_York",
  retryCount: 3,
}, async (event) => {
  try {
    logger.info("Starting scheduled cleanup of orphaned temp photos");
    
    const bucket = getStorage().bucket();
    
    // Get temp files older than 2 weeks (more conservative than 1 hour)
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    
    // List all files in temp/events/ directory
    const [files] = await bucket.getFiles({
      prefix: 'temp/events/',
    });

    logger.info(`Found ${files.length} files in temp/events/ directory`);

    // Process files concurrently for better performance
    const fileProcessingPromises = files.map(async (file) => {
      try {
        // Get file metadata
        const [metadata] = await file.getMetadata();
        const createdAt = new Date(metadata.timeCreated || Date.now());
        
        // Check if file is older than 2 weeks
        if (createdAt < twoWeeksAgo) {
          await file.delete();
          logger.info(`Scheduled cleanup: Deleted orphaned temp file: ${file.name}`);
          return { success: true, fileName: file.name, action: 'deleted' };
        } else {
          logger.debug(`Scheduled cleanup: Skipping recent file: ${file.name} (created: ${createdAt})`);
          return { success: true, fileName: file.name, action: 'skipped' };
        }
      } catch (error) {
        const errorMsg = `Scheduled cleanup: Failed to process file ${file.name}: ${error}`;
        logger.error(errorMsg);
        return { success: false, fileName: file.name, error: errorMsg };
      }
    });

    // Wait for all file processing to complete
    const results = await Promise.allSettled(fileProcessingPromises);
    
    // Process results
    let cleanedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    results.forEach((result) => {
      if (result.status === 'fulfilled') {
        const fileResult = result.value;
        if (fileResult.success) {
          if (fileResult.action === 'deleted') {
            cleanedCount++;
          } else if (fileResult.action === 'skipped') {
            skippedCount++;
          }
        } else {
          errors.push(fileResult.error || 'Unknown error');
        }
      } else {
                 // Promise was rejected
         errors.push(`Promise rejected: ${String(result.reason)}`);
      }
    });

    logger.info(`Scheduled cleanup completed: ${cleanedCount} files deleted, ${errors.length} errors`);

    // Log summary for monitoring
    if (cleanedCount > 0) {
      logger.warn(`Scheduled cleanup: Removed ${cleanedCount} orphaned temp files`);
    }
    
    if (errors.length > 0) {
      logger.error(`Scheduled cleanup: ${errors.length} errors occurred during cleanup`);
    }

  } catch (error: unknown) {
    logger.error("Error in scheduled cleanup of temp photos:", error);
    
    // For scheduled functions, we don't want to throw as it might prevent future executions
    // Just log the error for monitoring
    if (error instanceof Error) {
      logger.error(`Scheduled cleanup failed: ${error.message}`);
    } else {
      logger.error(`Scheduled cleanup failed: ${String(error)}`);
    }
  }
});
