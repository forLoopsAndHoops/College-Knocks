/**
 * Knock System Cloud Functions
 * Handles group knock invitations and knock processing
 */

import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { HttpsError } from "firebase-functions/v2/https";

// Types for group knock management
interface UserProfile {
  username: string;
  school: string;
  profilePic?: string;
  isDeleted?: boolean; // Added for safe profile
}

interface UserPrivateData {
  friends?: string[];
  knockedEventIDs?: string[];
  groupKnockRequests?: any[];
  sentGroupKnockRequests?: any[];
  unviewedGroupKnockRequests?: number;
  formingKnocks?: { [eventId: string]: string }; // Map of eventId -> knockId for efficient lookup
}

interface FriendProfile {
  userId: string;
  username: string;
  profilePic: string | null;
}

interface EventData {
  title: string;
  [key: string]: any;
}

/**
 * Validates the request data and basic authentication
 */
function validateRequest(data: any, fromUserId: string): { eventId: string; friendId: string } {
  if (!data.eventId || typeof data.eventId !== 'string') {
    throw new HttpsError("invalid-argument", "Event ID is required");
  }

  if (!data.friendId || typeof data.friendId !== 'string') {
    throw new HttpsError("invalid-argument", "Friend ID is required");
  }

  const friendId = data.friendId.trim();
  if (friendId === '') {
    throw new HttpsError("invalid-argument", "Friend ID cannot be empty");
  }

  return {
    eventId: data.eventId,
    friendId: friendId
  };
}

/**
 * Centralized function to fetch user public profile
 */
async function getUserPublicProfile(
  transaction: admin.firestore.Transaction,
  userId: string,
  db: admin.firestore.Firestore
): Promise<UserProfile> {
  const userPublicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
  const userPublicProfileDoc = await transaction.get(userPublicProfileRef);
  
  if (!userPublicProfileDoc.exists) {
    throw new HttpsError("not-found", "User profile not found");
  }

  const userData = userPublicProfileDoc.data();
  if (!userData || !userData.username || userData.username.trim() === '') {
    throw new HttpsError("failed-precondition", "User must have a username");
  }

  return {
    username: userData.username,
    school: userData.school,
    profilePic: userData.profilePic
  };
}

/**
 * Safe version that shows "Deleted Account" for deleted users
 */
async function getUserPublicProfileSafe(
  transaction: admin.firestore.Transaction,
  userId: string,
  db: admin.firestore.Firestore
): Promise<UserProfile> {
  // Check main user document first
  const userMainRef = db.collection("users").doc(userId);
  const userMainDoc = await transaction.get(userMainRef);
  
  if (!userMainDoc.exists) {
    throw new HttpsError("not-found", "User not found");
  }
  
  const userMainData = userMainDoc.data();
  if (userMainData?.isDeleted) {
    // Return deleted user profile instead of throwing error
    return {
      username: "Deleted Account",
      school: "",
      profilePic: "",
      isDeleted: true
    } as UserProfile;
  }
  
  // User is not deleted, proceed with normal profile fetch
  return await getUserPublicProfile(transaction, userId, db);
}

/**
 * Centralized function to fetch user private data
 */
async function getUserPrivateData(
  transaction: admin.firestore.Transaction,
  userId: string,
  db: admin.firestore.Firestore
): Promise<UserPrivateData> {
  const userPrivateDataRef = db.collection("users").doc(userId).collection("private").doc("data");
  const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
  
  if (!userPrivateDataDoc.exists) {
    throw new HttpsError("not-found", "User private data not found");
  }

  const userData = userPrivateDataDoc.data();
  if (!userData) {
    throw new HttpsError("internal", "User private data is corrupted");
  }

  return userData as UserPrivateData;
}

/**
 * Safe version for private data (only for current user)
 */
async function getUserPrivateDataSafe(
  transaction: admin.firestore.Transaction,
  userId: string,
  db: admin.firestore.Firestore
): Promise<UserPrivateData> {
  // Check main user document first
  const userMainRef = db.collection("users").doc(userId);
  const userMainDoc = await transaction.get(userMainRef);
  
  if (!userMainDoc.exists) {
    throw new HttpsError("not-found", "User not found");
  }
  
  const userMainData = userMainDoc.data();
  if (userMainData?.isDeleted) {
    throw new HttpsError("permission-denied", "User account has been deleted");
  }
  
  // User is not deleted, proceed with normal private data fetch
  return await getUserPrivateData(transaction, userId, db);
}

/**
 * Validates business logic before transaction
 */
function validateBusinessLogic(
  fromUserProfile: UserProfile,
  fromUserPrivateData: UserPrivateData,
  friendId: string,
  eventId: string
): void {
  // Check if sender has already knocked on this event
  const senderKnockedEventIDs = fromUserPrivateData.knockedEventIDs || [];
  if (senderKnockedEventIDs.includes(eventId)) {
    throw new HttpsError("already-exists", "You have already knocked on this event");
  }

  // Check if sender has already sent a group knock invitation to this friend for this event
  const sentGroupKnockRequests = fromUserPrivateData.sentGroupKnockRequests || [];
  const existingInvitation = sentGroupKnockRequests.find((request: any) => 
    request.toUserId === friendId && request.eventId === eventId
  );
  if (existingInvitation) {
    throw new HttpsError("already-exists", "You have already sent a group knock invitation to this friend for this event");
  }

  // Validate that the friend ID is actually a friend
  const senderFriends = fromUserPrivateData.friends || [];
  if (!senderFriends.includes(friendId)) {
    throw new HttpsError("invalid-argument", "Selected user is not your friend");
  }
}

/**
 * Rate limiting check within transaction for atomicity
 */
async function checkRateLimitInTransaction(
  transaction: admin.firestore.Transaction,
  userId: string,
  actionType: string,
  rateLimitCount: number,
  rateLimitWindowMs: number,
  db: admin.firestore.Firestore
): Promise<void> {
  const now = admin.firestore.Timestamp.now();
  const rateLimitRef = db.collection("rateLimits").doc(userId);
  const rateLimitDoc = await transaction.get(rateLimitRef);

  const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() || {} : {};
  const requestTimestamps = rateLimitData[actionType] || [];
  
  // Filter out timestamps older than the rate limit window
  const recentTimestamps = requestTimestamps.filter(
    (timestamp: admin.firestore.Timestamp) => now.toMillis() - timestamp.toMillis() < rateLimitWindowMs
  );

  if (recentTimestamps.length >= rateLimitCount) {
    throw new HttpsError("resource-exhausted", `Rate limit exceeded: Maximum ${rateLimitCount} ${actionType} per hour. Please try again later.`);
  }

  // Update rate limit atomically with other operations
  const newTimestamps = [...recentTimestamps, now];
  transaction.set(rateLimitRef, { [actionType]: newTimestamps }, { merge: true });
}

// Send group knock invite cloud function
export const sendGroupKnockInvite = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const RATE_LIMIT_COUNT = 10; // Max 10 group knock invites per hour
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated");
    }

    const { data } = request;
    const fromUserId = request.auth.uid;
    
    // Validate request data
    const { eventId, friendId } = validateRequest(data, fromUserId);

    const db = admin.firestore();
    let friendProfile: FriendProfile | null = null;

    // Use a transaction for atomic operations
    await db.runTransaction(async (transaction) => {
      // --- ALL READS FIRST ---
      
      // 1. Get sender's public profile and private data
      const fromUserProfile = await getUserPublicProfileSafe(transaction, fromUserId, db);
      const fromUserPrivateData = await getUserPrivateDataSafe(transaction, fromUserId, db);

      // 2. Get event data to validate it exists and is not deleted
      const eventRef = db.collection("schools").doc(fromUserProfile.school).collection("events").doc(eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data() as EventData;
      if (!eventData) {
        throw new HttpsError("internal", "Event data is corrupted");
      }

      if (eventData.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot send group knock invitation for a deleted event");
      }

      // 3. Validate business logic
      validateBusinessLogic(fromUserProfile, fromUserPrivateData, friendId, eventId);

      // 4. Get friend's public profile
      const friendPublicProfile = await getUserPublicProfileSafe(transaction, friendId, db);
      friendProfile = {
        userId: friendId,
        username: friendPublicProfile.username,
        profilePic: friendPublicProfile.profilePic || null
      };

      // 5. Get event public info for the title
      const eventPublicInfoRef = db.collection("schools").doc(fromUserProfile.school).collection("events").doc(eventId).collection("public").doc("info");
      const eventPublicInfoDoc = await transaction.get(eventPublicInfoRef);
      const eventPublicInfo = eventPublicInfoDoc.exists ? eventPublicInfoDoc.data() : null;
      
      // 6. Check if user already has a forming knock for this event
      let knockId: string = "";
      let existingKnock = false;
      
      if (fromUserPrivateData?.formingKnocks && fromUserPrivateData.formingKnocks[eventId]) {
        // Check if the forming knock for this event exists and is valid
        const existingKnockId = fromUserPrivateData.formingKnocks[eventId];
        const knockRef = db.collection("knocks").doc(existingKnockId);
        const knockDoc = await transaction.get(knockRef);
        if (knockDoc.exists) {
          const knockData = knockDoc.data();
          if (knockData?.eventId === eventId && knockData?.status === "forming") {
            knockId = existingKnockId;
            existingKnock = true;
          }
        }
      }

      // 7. Check rate limit within transaction (atomic) - AFTER all reads
      await checkRateLimitInTransaction(
        transaction, 
        fromUserId, 
        "sendGroupKnockInvite", 
        RATE_LIMIT_COUNT, 
        RATE_LIMIT_WINDOW_MS, 
        db
      );

      // --- ALL WRITES AFTER READS ---

      // 8. Create group knock invitation using only user private data
      const now = admin.firestore.Timestamp.now();
      const invitationId = db.collection("knockInvitations").doc().id; // Generate ID for reference
      
      // If no existing forming knock, create a new one
      if (!existingKnock) {
        knockId = db.collection("knocks").doc().id;
        
        // Create the forming knock
        const knockRef = db.collection("knocks").doc(knockId);
        transaction.set(knockRef, {
          knockId: knockId,
          eventId: eventId,
          initiatedBy: fromUserId,
          initiatedByUsername: fromUserProfile.username,
          status: "forming",
          createdAt: now,
          updatedAt: now,
          isGroupKnock: true,
          memberCount: 1, // Just the initiator for now
          members: [{
            userId: fromUserId,
            username: fromUserProfile.username,
            profilePic: fromUserProfile.profilePic || null,
            joinedAt: now,
            invitedBy: null
          }],
          permissions: [], // Will be populated when friends accept
          hostId: eventData.createdBy,
          eventTitle: eventPublicInfo?.title || "Untitled Event",
          isDeleted: false // Explicitly set isDeleted to false for new knocks
        });
        
        // Add knock to user's forming knocks map
        const fromUserPrivateDataRef = db.collection("users").doc(fromUserId).collection("private").doc("data");
        transaction.update(fromUserPrivateDataRef, {
          [`formingKnocks.${eventId}`]: knockId
        });
      }

      // Update friend's private data to include the invitation
      const friendPrivateDataRef = db.collection("users").doc(friendProfile.userId).collection("private").doc("data");
      transaction.update(friendPrivateDataRef, {
        groupKnockRequests: admin.firestore.FieldValue.arrayUnion({
          invitationId: invitationId,
          knockId: knockId, // Link to the forming knock
          fromUserId: fromUserId,
          fromUsername: fromUserProfile.username,
          eventId: eventId,
          eventTitle: eventPublicInfo?.title || "Untitled Event",
          timestamp: now,
          status: "pending"
        })
      });

      // Update sender's private data to track sent invitations
      const fromUserPrivateDataRef = db.collection("users").doc(fromUserId).collection("private").doc("data");
      transaction.update(fromUserPrivateDataRef, {
        sentGroupKnockRequests: admin.firestore.FieldValue.arrayUnion({
          invitationId: invitationId,
          knockId: knockId, // Link to the forming knock
          toUserId: friendProfile.userId,
          toUsername: friendProfile.username,
          eventId: eventId,
          eventTitle: eventPublicInfo?.title || "Untitled Event",
          timestamp: now,
          status: "pending"
        })
      });

      logger.info(`Group knock invitation sent from ${fromUserId} to ${friendProfile.username} for event ${eventId}`);
    });

    if (!friendProfile) {
      throw new HttpsError("internal", "Failed to process friend profile");
    }

    const finalFriendProfile = friendProfile as FriendProfile;
    
    return { 
      success: true, 
      message: `Knock invitation sent successfully to ${finalFriendProfile.username}`,
      invitedFriend: finalFriendProfile.username
    };
  }
);

// Accept knock invitation cloud function
export const acceptKnockInvitation = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const RATE_LIMIT_COUNT = 5; // Max 5 acceptances per hour
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated");
    }

    const { data } = request;
    const userId = request.auth.uid;
    
    // Validate required fields
    if (!data.invitationId || typeof data.invitationId !== 'string') {
      throw new HttpsError("invalid-argument", "Invitation ID is required");
    }

    const invitationId = data.invitationId.trim();
    if (invitationId === '') {
      throw new HttpsError("invalid-argument", "Invitation ID cannot be empty");
    }

    const db = admin.firestore();
    let invitationData: any = null;

    // Use a transaction for atomic operations
    await db.runTransaction(async (transaction) => {
      // --- ALL READS FIRST ---
      
      // 1. Get user's private data to find the invitation
      const userPrivateDataRef = db.collection("users").doc(userId).collection("private").doc("data");
      const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
      
      if (!userPrivateDataDoc.exists) {
        throw new HttpsError("not-found", "User private data not found");
      }

      const userPrivateData = userPrivateDataDoc.data();
      if (!userPrivateData) {
        throw new HttpsError("internal", "User private data is corrupted");
      }

      // 2. Find the invitation in user's group knock requests
      const groupKnockRequests = userPrivateData.groupKnockRequests || [];
      const invitation = groupKnockRequests.find((req: any) => req.invitationId === invitationId);
      
      if (!invitation) {
        throw new HttpsError("not-found", "Invitation not found");
      }

      invitationData = invitation;

      // 3. Check if invitation is still pending
      if (invitationData.status !== "pending") {
        throw new HttpsError("failed-precondition", "Invitation has already been processed");
      }

      // 4. Check if invitation has expired (optional - can add expiration logic later)
      const now = admin.firestore.Timestamp.now();

      // 5. Get user's public profile
      const userProfile = await getUserPublicProfileSafe(transaction, userId, db);

      // 6. Verify the event exists and is not deleted
      const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(invitationData.eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot accept group knock invitation for a deleted event");
      }

      // 7. Get the forming knock that was created when invitation was sent
      const knockId = invitationData.knockId;
      if (!knockId) {
        throw new HttpsError("internal", "Invitation is not linked to a knock");
      }
      
      const knockRef = db.collection("knocks").doc(knockId);
      const knockDoc = await transaction.get(knockRef);
      
      if (!knockDoc.exists) {
        throw new HttpsError("not-found", "Linked knock not found");
      }
      
      const knockData = knockDoc.data();
      if (!knockData || knockData.status !== "forming") {
        throw new HttpsError("failed-precondition", "Knock is not in forming status");
      }

      // 8. Get sender's private data (READ)
      const senderPrivateDataRef = db.collection("users").doc(invitationData.fromUserId).collection("private").doc("data");
      const senderPrivateDataDoc = await transaction.get(senderPrivateDataRef);

      // 9. Get recipient's private data (READ) - already have this from step 1
      const recipientPrivateDataRef = db.collection("users").doc(userId).collection("private").doc("data");

      // 10. Check rate limit (AFTER all reads, BEFORE any writes)
      await checkRateLimitInTransaction(
        transaction,
        userId,
        "acceptKnockInvitation",
        RATE_LIMIT_COUNT,
        RATE_LIMIT_WINDOW_MS,
        db
      );

      // --- ALL WRITES AFTER READS ---

      // 11. Update invitation status in user's private data (will be done in step 13)

      // 12. Add user to the forming knock
      const existingMembers = knockData.members || [];
      const isAlreadyMember = existingMembers.some((member: any) => member.userId === userId);
      
      if (!isAlreadyMember) {
        // Add user to members array
        transaction.update(knockRef, {
          members: admin.firestore.FieldValue.arrayUnion({
            userId: userId,
            username: userProfile.username,
            profilePic: userProfile.profilePic || null,
            joinedAt: now,
            invitedBy: invitationData.fromUserId
          }),
          memberCount: admin.firestore.FieldValue.increment(1),
          permissions: admin.firestore.FieldValue.arrayUnion(userId), // Add to permissions array
          updatedAt: now
        });
      }

      // 12. Update sender's private data to mark invitation as accepted
      if (senderPrivateDataDoc.exists) {
        const senderData = senderPrivateDataDoc.data();
        const sentRequests = senderData?.sentGroupKnockRequests || [];
        
        // Update the specific invitation status
        const updatedRequests = sentRequests.map((request: any) => {
          if (request.invitationId === invitationId) {
            return { ...request, status: "accepted" };
          }
          return request;
        });

        transaction.update(senderPrivateDataRef, {
          sentGroupKnockRequests: updatedRequests
        });
      }

      // 13. Remove invitation from recipient's groupKnockRequests array and add to accepted
      const updatedRequests = groupKnockRequests.filter((request: any) => 
        request.invitationId !== invitationId
      );

      transaction.update(recipientPrivateDataRef, {
        groupKnockRequests: updatedRequests
      });

      logger.info(`Knock invitation accepted by ${userId} for event ${invitationData.eventId}`);
    });

    if (!invitationData) {
      throw new HttpsError("internal", "Failed to process invitation data");
    }

    return { 
      success: true, 
      message: "Knock invitation accepted successfully. You can now send the knock when ready.",
      eventId: invitationData.eventId,
      eventTitle: invitationData.eventTitle,
      knockId: invitationData.knockId
    };
  }
);

// Reject group knock request cloud function
export const rejectGroupKnockRequest = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
    const RATE_LIMIT_COUNT = 5; // Max 5 rejections per hour
    const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated");
    }

    const { data } = request;
    const userId = request.auth.uid;
    const { request: groupKnockRequest } = data;

    if (!groupKnockRequest || !groupKnockRequest.invitationId) {
      throw new HttpsError("invalid-argument", "Group knock request with invitation ID is required");
    }

    const invitationId = groupKnockRequest.invitationId;
    const db = admin.firestore();

    // Use a transaction for atomic operations
    await db.runTransaction(async (transaction) => {
      // --- ALL READS FIRST ---
      
      // 1. Get user's private data
      const userPrivateDataRef = db.collection("users").doc(userId).collection("private").doc("data");
      const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
      
      if (!userPrivateDataDoc.exists) {
        throw new HttpsError("not-found", "User private data not found");
      }

      const userPrivateData = userPrivateDataDoc.data();
      if (!userPrivateData) {
        throw new HttpsError("internal", "User private data is corrupted");
      }

      // 2. Check rate limit within transaction (atomic)
      await checkRateLimitInTransaction(
        transaction, 
        userId, 
        "rejectGroupKnockRequest", 
        RATE_LIMIT_COUNT, 
        RATE_LIMIT_WINDOW_MS, 
        db
      );

      // 3. Validate that the invitation exists in user's group knock requests
      const groupKnockRequests = userPrivateData.groupKnockRequests || [];
      const invitation = groupKnockRequests.find((request: any) => request.invitationId === invitationId);
      
      if (!invitation) {
        throw new HttpsError("not-found", "Group knock invitation not found");
      }

      // 4. Get user's profile to get their school
      const userProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const userProfileDoc = await transaction.get(userProfileRef);
      
      if (!userProfileDoc.exists) {
        throw new HttpsError("not-found", "User profile not found");
      }

      const userProfile = userProfileDoc.data();
      if (!userProfile?.school) {
        throw new HttpsError("failed-precondition", "User must have a school set");
      }

      // 5. Verify the event exists and is not deleted
      const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(invitation.eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot reject group knock invitation for a deleted event");
      }

      // --- ALL WRITES AFTER READS ---

      // 4. Remove the invitation from user's group knock requests
      const updatedRequests = groupKnockRequests.filter((request: any) => 
        request.invitationId !== invitationId
      );

      transaction.update(userPrivateDataRef, {
        groupKnockRequests: updatedRequests
      });

      // 5. Remove the invitation from sender's sent group knock requests (delete entirely)
      const fromUserId = groupKnockRequest.fromUserId;
      if (fromUserId) {
        const fromUserPrivateDataRef = db.collection("users").doc(fromUserId).collection("private").doc("data");
        const fromUserPrivateDataDoc = await transaction.get(fromUserPrivateDataRef);
        
        if (fromUserPrivateDataDoc.exists) {
          const fromUserPrivateData = fromUserPrivateDataDoc.data();
          if (fromUserPrivateData) {
            const sentRequests = fromUserPrivateData.sentGroupKnockRequests || [];
            const updatedSentRequests = sentRequests.filter((request: any) => 
              request.invitationId !== invitationId
            );

            transaction.update(fromUserPrivateDataRef, {
              sentGroupKnockRequests: updatedSentRequests
            });
          }
        }
      }
    });

    logger.info(`Group knock invitation deleted by ${userId} for invitation ${invitationId}`);
    return { 
      success: true, 
      message: "Group knock invitation deleted successfully" 
    };
});

// Add member to group knock cloud function
export const addToGroupKnock = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  const RATE_LIMIT_COUNT = 10; // Max 10 additions per hour
  const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;
  
  // Validate required fields
  if (!data.knockId || typeof data.knockId !== 'string') {
    throw new HttpsError("invalid-argument", "Knock ID is required");
  }
  
  if (!data.memberId || typeof data.memberId !== 'string') {
    throw new HttpsError("invalid-argument", "Member ID is required");
  }

  const knockId = data.knockId.trim();
  const memberId = data.memberId.trim();
  
  if (knockId === '' || memberId === '') {
    throw new HttpsError("invalid-argument", "Knock ID and Member ID cannot be empty");
  }

  const db = admin.firestore();

  // Use a transaction for atomic operations
  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get the knock document
    const knockRef = db.collection("knocks").doc(knockId);
    const knockDoc = await transaction.get(knockRef);
    
    if (!knockDoc.exists) {
      throw new HttpsError("not-found", "Knock not found");
    }

    const knockData = knockDoc.data();
    if (!knockData) {
      throw new HttpsError("internal", "Knock data is corrupted");
    }

    // 2. Validate knock is in forming status
    if (knockData.status !== "forming") {
      throw new HttpsError("failed-precondition", "Can only modify knocks in forming status");
    }

    // 3. Validate user is the knock initiator
    if (knockData.initiatedBy !== userId) {
      throw new HttpsError("permission-denied", "Only the knock initiator can modify the group");
    }

    // 4. Validate member is in permissions array
    if (!knockData.permissions.includes(memberId)) {
      throw new HttpsError("permission-denied", "No permission to add this member");
    }

    // 5. Check if member is already in the group
    const existingMembers = knockData.members || [];
    const isAlreadyMember = existingMembers.some((member: any) => member.userId === memberId);
    
    if (isAlreadyMember) {
      throw new HttpsError("already-exists", "Member is already in the group");
    }

    // 6. Verify the event exists and is not deleted
    const eventId = knockData.eventId;
    const userProfile = await getUserPublicProfileSafe(transaction, userId, db);
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }

    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot modify group knock for a deleted event");
    }

    // 7. Get member's public profile
    const memberProfile = await getUserPublicProfileSafe(transaction, memberId, db);

    // 7. Check rate limit within transaction (atomic)
    await checkRateLimitInTransaction(
      transaction, 
      userId, 
      "addToGroupKnock", 
      RATE_LIMIT_COUNT, 
      RATE_LIMIT_WINDOW_MS, 
      db
    );

    // --- ALL WRITES AFTER READS ---

    // 9. Add member to the knock
    const now = admin.firestore.Timestamp.now();
    transaction.update(knockRef, {
      members: admin.firestore.FieldValue.arrayUnion({
        userId: memberId,
        username: memberProfile.username,
        profilePic: memberProfile.profilePic || null,
        joinedAt: now,
        invitedBy: userId
      }),
      memberCount: admin.firestore.FieldValue.increment(1),
      updatedAt: now
    });

    logger.info(`Member ${memberId} added to group knock ${knockId} by ${userId}`);
  });

  return { 
    success: true, 
    message: "Member added to group knock successfully"
  };
});

// Remove member from group knock cloud function
export const removeFromGroupKnock = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  const RATE_LIMIT_COUNT = 10; // Max 10 removals per hour
  const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;
  
  // Validate required fields
  if (!data.knockId || typeof data.knockId !== 'string') {
    throw new HttpsError("invalid-argument", "Knock ID is required");
  }
  
  if (!data.memberId || typeof data.memberId !== 'string') {
    throw new HttpsError("invalid-argument", "Member ID is required");
  }

  const knockId = data.knockId.trim();
  const memberId = data.memberId.trim();
  
  if (knockId === '' || memberId === '') {
    throw new HttpsError("invalid-argument", "Knock ID and Member ID cannot be empty");
  }

  const db = admin.firestore();

  // Use a transaction for atomic operations
  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get the knock document
    const knockRef = db.collection("knocks").doc(knockId);
    const knockDoc = await transaction.get(knockRef);
    
    if (!knockDoc.exists) {
      throw new HttpsError("not-found", "Knock not found");
    }

    const knockData = knockDoc.data();
    if (!knockData) {
      throw new HttpsError("internal", "Knock data is corrupted");
    }

    // 2. Validate knock is in forming status
    if (knockData.status !== "forming") {
      throw new HttpsError("failed-precondition", "Can only modify knocks in forming status");
    }

    // 3. Validate user is the knock initiator OR the member being removed
    if (knockData.initiatedBy !== userId && memberId !== userId) {
      throw new HttpsError("permission-denied", "Only the knock initiator or the member themselves can remove members");
    }

    // 4. If initiator is removing someone else, validate member is in permissions array
    if (knockData.initiatedBy === userId && memberId !== userId) {
      if (!knockData.permissions.includes(memberId)) {
        throw new HttpsError("permission-denied", "No permission to remove this member");
      }
    }

    // 5. Verify the event exists and is not deleted
    const eventId = knockData.eventId;
    const userProfile = await getUserPublicProfileSafe(transaction, userId, db);
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }

    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot modify group knock for a deleted event");
    }

    // 6. Check if member is in the group
    const existingMembers = knockData.members || [];
    const memberToRemove = existingMembers.find((member: any) => member.userId === memberId);
    
    if (!memberToRemove) {
      throw new HttpsError("not-found", "Member is not in the group");
    }

    // 7. Check rate limit within transaction (atomic)
    await checkRateLimitInTransaction(
      transaction, 
      userId, 
      "removeFromGroupKnock", 
      RATE_LIMIT_COUNT, 
      RATE_LIMIT_WINDOW_MS, 
      db
    );

    // --- ALL WRITES AFTER READS ---

    // 8. Remove member from the knock
    const updatedMembers = existingMembers.filter((member: any) => member.userId !== memberId);
    const now = admin.firestore.Timestamp.now();
    
    transaction.update(knockRef, {
      members: updatedMembers,
      memberCount: updatedMembers.length,
      updatedAt: now
    });

    logger.info(`Member ${memberId} removed from group knock ${knockId} by ${userId}`);
  });

  return { 
    success: true, 
    message: "Member removed from group knock successfully"
  };
});