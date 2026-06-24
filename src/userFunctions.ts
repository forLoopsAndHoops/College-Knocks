/**
 * User System Cloud Functions
 * Handles user profile creation and management
 */

import {onCall, HttpsError} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";

// Create user profile cloud function
export const createUserProfile = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  // Check if user is authenticated
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated to create profile");
  }

    const {data} = request;
    const userId = request.auth.uid;

    // Log the incoming data for debugging
    logger.info("Received user profile creation data:",
      JSON.stringify(data, null, 2));

    // Validate required fields
    if (!data.school) {
      throw new HttpsError("invalid-argument", "School is required");
    }

    // Validate school
    const validSchools = ["Colgate", "testU"]; // Add more schools
    if (!validSchools.includes(data.school)) {
      throw new HttpsError("invalid-argument", "Invalid school selection");
    }

    // Get user auth data
    const userRecord = await admin.auth().getUser(userId);
          if (!userRecord) {
        throw new HttpsError("not-found", "User not found in authentication system");
      }

      // Initialize Firestore
      const db = admin.firestore();

      // transaction ensures atomicity for checking existence and creating profile
      const userRef = db.collection("users").doc(userId);

    await db.runTransaction(async (transaction) => {
      // --- START: ALL READS FIRST (Firestore requirement) ---
      const existingProfile = await transaction.get(userRef);
      // --- END: ALL READS COMPLETE ---

      // --- START: VALIDATION LOGIC ---
      if (existingProfile.exists) {
        throw new HttpsError("already-exists", "User profile already exists");
      }
      // --- END: VALIDATION LOGIC ---

      // Create public profile data
      const publicProfile = {
        username: "", // Will be set later in profile screen
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        school: data.school,
        // Profile fields
        profilePic: "",
        bio: "",
        instagram: "",
        homeTown: "",
        classYear: null,
        photoPaths: [],
      };

      // Create private user data
      const privateData = {
        email: userRecord.email || "",
        // Friend system arrays and counters
        friends: [],
        friendRequests: [],
        sentFriendRequests: [],
        // Group knock request arrays (for friend invitations)
        groupKnockRequests: [],
        sentGroupKnockRequests: [],
        // Co-host invitation arrays and counters
        coHostInvitations: [],
        sentCoHostInvitations: [],
        cohostedEvents: [], // Array of events user is co-hosting
        // Event attendance tracking
        eventsAccepted: [],

        phoneNumber: "",
        // Event interactions (new)
        likedEvents: [],
        knockedEventIDs: [], // Array of event IDs user has knocked on (for duplicate prevention)
        // Forming knocks tracking
        formingKnocks: {}, // Map of eventId -> knockId for efficient lookup
      };

      // Set the main user document with isDeleted field
      transaction.set(userRef, {
        isDeleted: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });

      // Set both subcollections within the transaction
      transaction.set(userRef.collection('public').doc('profile'), publicProfile);
      transaction.set(userRef.collection('private').doc('data'), privateData);
    });

    logger.info(`profile created for user: ${userId}, school: ${data.school}`);

        return {
      success: true,
      message: "User profile created successfully",
      userId: userId,
      school: data.school,
    };
  });

// A single, robust transaction for both rate-limiting and profile updates
export const updateUserProfile = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 20,
  enforceAppCheck: true
}, async (request) => {
  // Define a unique key for this specific action to be used in Firestore
  const ACTION_TYPE = 'updateUserProfile';
  const RATE_LIMIT_COUNT = 5; // Max 5 updates
  const RATE_LIMIT_WINDOW_MS = 60000; // In 60 seconds

  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated to update profile");
  }

    const { data } = request;
    const userId = request.auth.uid;
    const db = admin.firestore();

    logger.info("Received user profile update data:", JSON.stringify(data, null, 2));

    // The entire process runs in a single transaction
    await db.runTransaction(async (transaction) => {
      // --- START: ALL READS FIRST (Firestore requirement) ---

      const rateLimitRef = db.collection("rateLimits").doc(userId);
      const rateLimitDoc = await transaction.get(rateLimitRef);
      const now = admin.firestore.Timestamp.now();

      // Get user's current public profile
      const userRef = db.collection("users").doc(userId);
      const publicProfileRef = userRef.collection("public").doc("profile");
      const publicProfileDoc = await transaction.get(publicProfileRef);
      if (!publicProfileDoc.exists) {
        throw new HttpsError("not-found", "User profile not found");
      }
      const currentProfile = publicProfileDoc.data();
      if (!currentProfile) {
        throw new HttpsError("internal", "User profile data is corrupted");
      }

      // Validate input data
      if (!data || typeof data !== 'object') {
        throw new HttpsError("invalid-argument", "Invalid update data provided");
      }

      const updates = data.updates || {};
      
      // Whitelist of allowed fields for profile updates
      const allowedFields = [
        'username', 
        'bio', 
        'instagram', 
        'homeTown', 
        'classYear'
      ];
      
      // Validate that only allowed fields are being updated
      const invalidFields = Object.keys(updates).filter(field => !allowedFields.includes(field));
      if (invalidFields.length > 0) {
        throw new HttpsError("invalid-argument", `Invalid fields provided: ${invalidFields.join(', ')}. Allowed fields: ${allowedFields.join(', ')}`);
      }
      
      // Ensure at least one field is being updated
      if (Object.keys(updates).length === 0) {
        throw new HttpsError("invalid-argument", "No valid fields provided for update");
      }
      
      // Server-side validation: Check if any fields actually changed
      let hasAnyChanges = false;
      for (const [field, newValue] of Object.entries(updates)) {
        const currentValue = currentProfile[field];
        if (newValue !== currentValue) {
          hasAnyChanges = true;
          break;
        }
      }
      
      if (!hasAnyChanges) {
        throw new HttpsError("invalid-argument", "No changes detected in provided fields");
      }

              // Validate username if provided
        if (updates.username) {
          const validation = validateUsername(updates.username);
          if (!validation.isValid) {
            throw new HttpsError("invalid-argument", validation.error || "Invalid username");
          }

          const newUsername = updates.username.toLowerCase();
          
          // Check if username is already taken using global usernames collection
          const usernameRef = db.collection("usernames").doc(newUsername);
          const usernameDoc = await transaction.get(usernameRef);
          
          if (usernameDoc.exists) {
            const existingUserId = usernameDoc.data()?.userId;
            // Allow if it's the same user (updating their own username)
            if (existingUserId !== userId) {
              throw new HttpsError("already-exists", "Username already taken");
            }
        }
        
        updates.username = newUsername;
      }

      // Validate classYear if provided
      if (updates.classYear !== undefined) {
        const validClassYears = ["'26", "'27", "'28", "'29"];
        if (typeof updates.classYear !== 'string' || !validClassYears.includes(updates.classYear)) {
          throw new HttpsError("invalid-argument", "Invalid class year");
        }
      }

      // --- START: TEXT LENGTH VALIDATION ---
      // Validate bio length (max 500 characters)
      if (updates.bio !== undefined) {
        if (typeof updates.bio !== 'string') {
          throw new HttpsError("invalid-argument", "Bio must be a string");
        }
        if (updates.bio.length > 160) {
          throw new HttpsError("invalid-argument", "Bio must be 160 characters or less");
        }
      }

      // Validate Instagram handle length (max 30 characters)
      if (updates.instagram !== undefined) {
        if (typeof updates.instagram !== 'string') {
          throw new HttpsError("invalid-argument", "Instagram handle must be a string");
        }
        if (updates.instagram.length > 30) {
          throw new HttpsError("invalid-argument", "Instagram handle must be 30 characters or less");
        }
        // Optional: Add Instagram handle format validation
        if (updates.instagram && !/^[a-zA-Z0-9._]+$/.test(updates.instagram)) {
          throw new HttpsError("invalid-argument", "Instagram handle can only contain letters, numbers, dots, and underscores");
        }
      }

      // Validate home town length (max 100 characters)
      if (updates.homeTown !== undefined) {
        if (typeof updates.homeTown !== 'string') {
          throw new HttpsError("invalid-argument", "Home town must be a string");
        }
        if (updates.homeTown.length > 50) {
          throw new HttpsError("invalid-argument", "Home town must be 50 characters or less");
        }
      }


      // --- END: TEXT LENGTH VALIDATION ---

      // --- END: ALL READS COMPLETE ---

      // --- START: RATE LIMITING LOGIC (ACTION-SPECIFIC) ---
      // Get the existing data or an empty object
      const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() || {} : {};
      // Access the timestamps array specific to this action
      const requestTimestamps = rateLimitData[ACTION_TYPE] || [];
      
      const recentTimestamps = requestTimestamps.filter(
        (timestamp: admin.firestore.Timestamp) => now.toMillis() - timestamp.toMillis() < RATE_LIMIT_WINDOW_MS
      );

      if (recentTimestamps.length >= RATE_LIMIT_COUNT) {
        throw new HttpsError("resource-exhausted", "Rate limit exceeded. Please try again later.");
      }
      
      const newTimestamps = [...recentTimestamps, now];
      
      // Update the document with the new, action-specific timestamps array
      transaction.set(rateLimitRef, { [ACTION_TYPE]: newTimestamps }, { merge: true });
      // --- END: RATE LIMITING LOGIC (ACTION-SPECIFIC) ---

      // --- START: USER PROFILE UPDATE LOGIC ---
      
      // Only update fields that have actually changed
      const changedFields: any = {};
      let hasChanges = false;
      
      for (const [field, newValue] of Object.entries(updates)) {
        const currentValue = currentProfile[field];
        if (newValue !== currentValue) {
          changedFields[field] = newValue;
          hasChanges = true;
        }
      }
      
      // Only proceed if there are actual changes
      if (hasChanges) {
        const updateData = {
          ...changedFields,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        // Update the public profile subcollection
        transaction.update(userRef.collection('public').doc('profile'), updateData);
        
        // Update global usernames collection only if username actually changed
        if (changedFields.username) {
          const newUsername = changedFields.username.toLowerCase();
          const currentUsername = currentProfile.username;
          
          // Remove old username from global collection if it exists and is different
          if (currentUsername && currentUsername !== newUsername) {
            const oldUsernameRef = db.collection("usernames").doc(currentUsername);
            transaction.delete(oldUsernameRef);
          }
          
          // Add new username to global collection
          const newUsernameRef = db.collection("usernames").doc(newUsername);
          transaction.set(newUsernameRef, {
            userId: userId,
            school: currentProfile.school,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
          });
        }
      }
      // --- END: USER PROFILE UPDATE LOGIC ---
    });

    logger.info(`Profile updated successfully for user: ${userId}`);
    return { success: true, message: "User profile updated successfully" };
  });

// Helper function to validate username format
function validateUsername(username: string): { isValid: boolean; error?: string } {
  // Username must be 3-20 characters, alphanumeric and underscores only
  const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
  
  if (!username) {
    return { isValid: false, error: 'Username is required' };
  }
  
  if (username.length < 3) {
    return { isValid: false, error: 'Username must be at least 3 characters' };
  }
  
  if (username.length > 20) {
    return { isValid: false, error: 'Username must be 20 characters or less' };
  }
  
  if (!usernameRegex.test(username)) {
    return { isValid: false, error: 'Username can only contain letters, numbers, and underscores' };
  }
  
  return { isValid: true };
}


