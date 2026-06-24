import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";

// Types
interface UserProfile {
  username: string;
  school: string;
  profilePic: string | null;
}

interface UserPrivateData {
  friends?: string[];
  knockedEventIDs?: string[];
  groupKnockRequests?: any[];
  sentGroupKnockRequests?: any[];
  unviewedGroupKnockRequests?: number;
  formingKnocks?: { [eventId: string]: string }; // Map of eventId -> knockId for efficient lookup
}

interface EventData {
  title: string;
  createdBy: string;
  exclusivity?: string;
  [key: string]: any;
}

interface KnockMember {
  userId: string;
  username?: string;
  profilePic?: string | null;
  joinedAt?: any; // Firestore timestamp
  invitedBy?: string | null;
}

interface HostEventInfo {
  pendingKnockIds?: string[];
  acceptedKnockIds?: string[];
  waitlistedKnockIds?: string[];
  rejectedKnockIds?: string[];
  acceptedCount?: number;
  pendingCount?: number;
  rejectedCount?: number;
  waitlistedCount?: number;
  knockerIDs?: string[];
  visibilitySettings?: {
    showTimePublic: boolean;
    showLocationPublic: boolean;
    showAcceptedCountPublic: boolean;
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
    throw new HttpsError("resource-exhausted", "Rate limit exceeded. Please try again later.");
  }
  
  // Add current timestamp
  const newTimestamps = [...recentTimestamps, now];
  
  // Update rate limit document
  transaction.set(rateLimitRef, { [actionType]: newTimestamps }, { merge: true });
}

// Helper function to filter out deleted users from knock members
async function filterDeletedUsers(
  transaction: admin.firestore.Transaction,
  members: any[],
  db: admin.firestore.Firestore
): Promise<any[]> {
  const validMembers = [];
  
  for (const member of members) {
    try {
      // Check if member is deleted
      const memberMainRef = db.collection("users").doc(member.userId);
      const memberMainDoc = await transaction.get(memberMainRef);
      
      if (!memberMainDoc.exists) {
        logger.warn(`Member ${member.userId} not found, filtering out`);
        continue;
      }
      
      const memberMainData = memberMainDoc.data();
      if (memberMainData?.isDeleted) {
        logger.info(`Filtering out deleted user ${member.userId} from knock members`);
        continue;
      }
      
      validMembers.push(member);
    } catch (error) {
      logger.error(`Error checking member ${member.userId} deletion status:`, error);
      // On error, include the member to be safe
      validMembers.push(member);
    }
  }
  
  return validMembers;
}

// Send knock cloud function (new architecture)
export const sendKnock = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  const RATE_LIMIT_COUNT = 10; // Max 10 knocks per hour
  const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;

  // Validate request data
  if (!data.eventId || typeof data.eventId !== 'string') {
    throw new HttpsError("invalid-argument", "Event ID is required");
  }

  const eventId = data.eventId;
  const db = admin.firestore();
  let userProfile: UserProfile | null = null;
  let eventData: EventData | null = null;
  let existingFormingKnock: any = null;
  let finalValidMembers: KnockMember[] = [];
  let finalIsGroupKnock = false;

  // Use a transaction for atomic operations
  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get user's public profile and private data
    userProfile = await getUserPublicProfile(transaction, userId, db);
    
    // Validate user has a school set
    if (!userProfile.school || userProfile.school.trim() === '') {
      throw new HttpsError("failed-precondition", "User must have a school set to knock on events");
    }

    // 2. Get event public info to validate it exists and get title
    const eventPublicInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("public").doc("info");
    const eventPublicInfoDoc = await transaction.get(eventPublicInfoRef);
    
    if (!eventPublicInfoDoc.exists) {
      throw new HttpsError("not-found", "Event public info not found - this may indicate a data integrity issue");
    }

    const eventPublicInfo = eventPublicInfoDoc.data();
    if (!eventPublicInfo || !eventPublicInfo.title) {
      throw new HttpsError("internal", "Event public info is corrupted or missing title");
    }

    // 3. Get event data to validate it exists (for createdBy and exclusivity)
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }

    eventData = eventDoc.data() as EventData;
    if (!eventData) {
      throw new HttpsError("internal", "Event data is corrupted");
    }

    // 4. Check if event is deleted
    if (eventData.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot knock on a deleted event");
    }

    // 5. Check if user is the event host
    if (eventData.createdBy === userId) {
      throw new HttpsError("invalid-argument", "You cannot knock on your own event");
    }

    // 6. Validate event exclusivity allows knocking
    if (eventData.exclusivity === 'Open Invite') {
      throw new HttpsError("invalid-argument", "You cannot knock on open invite events");
    }

    // 7. Get user's private data to check for forming knocks
    const userPrivateDataRef = db.collection("users").doc(userId).collection("private").doc("data");
    const userPrivateDataDoc = await transaction.get(userPrivateDataRef);
    
    if (!userPrivateDataDoc.exists) {
      throw new HttpsError("not-found", "User private data not found");
    }

    const userPrivateData = userPrivateDataDoc.data() as UserPrivateData;
    if (!userPrivateData) {
      throw new HttpsError("internal", "User private data is corrupted");
    }

    // 8. Check if user already has a forming knock for this event using efficient map lookup
    const formingKnocks = userPrivateData.formingKnocks || {};
    const existingKnockId = formingKnocks[eventId];
    
    if (existingKnockId) {
      // Verify the knock still exists and is in forming status
      const knockRef = db.collection("knocks").doc(existingKnockId);
      const knockDoc = await transaction.get(knockRef);
      
      if (knockDoc.exists) {
        const knockData = knockDoc.data();
        if (knockData && knockData.status === "forming" && knockData.eventId === eventId && knockData.initiatedBy === userId) {
          existingFormingKnock = knockData;
          existingFormingKnock.knockId = existingKnockId;
        }
      }
    }

    // 9. Check if user has already knocked on this event
    if (userPrivateData.knockedEventIDs && userPrivateData.knockedEventIDs.includes(eventId)) {
      throw new HttpsError("already-exists", "You have already knocked on this event");
    }

    // 10. Get host info to check existing knockers
    const hostInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("host").doc("info");
    const hostInfoDoc = await transaction.get(hostInfoRef);
    
    let existingKnockerIDs: string[] = [];
    if (hostInfoDoc.exists) {
      const hostInfo = hostInfoDoc.data() as HostEventInfo;
      existingKnockerIDs = hostInfo?.knockerIDs || [];
    }

    // 11. Check rate limit within transaction (atomic)
    await checkRateLimitInTransaction(
      transaction, 
      userId, 
      "sendKnock", 
      RATE_LIMIT_COUNT, 
      RATE_LIMIT_WINDOW_MS, 
      db
    );

    // --- ALL WRITES AFTER READS ---

    // 12. Process knock based on two conditions
    const now = admin.firestore.Timestamp.now();
    let knockId: string;
    let validMembers: KnockMember[] = [];
    let isGroupKnock = false;
    let shouldRemoveFromFormingKnocks = false;

    if (existingFormingKnock) {
      // Condition 2: User has a forming knock - process it
      knockId = existingFormingKnock.knockId;
      
      // First filter out members who have already knocked
      const availableMembers = existingFormingKnock.members.filter((member: any) => {
        // Validate member structure
        if (!member || typeof member !== 'object') return false;
        if (!member.userId || typeof member.userId !== 'string') return false;
        if (!member.username || typeof member.username !== 'string') return false;
        
        // Check if member has already knocked
        return !existingKnockerIDs.includes(member.userId);
      });
      
      // Then filter out deleted users
      validMembers = await filterDeletedUsers(transaction, availableMembers, db);
      
      isGroupKnock = existingFormingKnock.isGroupKnock;
      finalValidMembers = validMembers;
      finalIsGroupKnock = isGroupKnock;
      
      if (validMembers.length === 0) {
        throw new HttpsError("failed-precondition", "All members have already knocked on this event");
      }

      // Update the existing knock to pending status
      const knockRef = db.collection("knocks").doc(knockId);
      transaction.update(knockRef, {
        status: "pending",
        sentAt: now,
        updatedAt: now,
        memberCount: validMembers.length,
        members: validMembers
      });

      shouldRemoveFromFormingKnocks = true;

    } else {
      // Condition 1: User has no knock - create new solo knock
      knockId = db.collection("knocks").doc().id;
      
      validMembers = [{
        userId: userId,
        username: userProfile!.username,
        profilePic: userProfile!.profilePic || null,
        joinedAt: now,
        invitedBy: null
      }];
      
      isGroupKnock = false;
      finalValidMembers = validMembers;
      finalIsGroupKnock = isGroupKnock;

      // Create new knock document
      const knockRef = db.collection("knocks").doc(knockId);
      transaction.set(knockRef, {
        knockId: knockId,
        eventId: eventId,
        initiatedBy: userId,
        initiatedByUsername: userProfile!.username,
        status: "pending",
        createdAt: now,
        updatedAt: now,
        sentAt: now,
        isGroupKnock: false,
        memberCount: 1,
        members: validMembers,
        permissions: [],
        hostId: eventData.createdBy,
        eventTitle: eventPublicInfo.title, // Use the validated title
        isDeleted: false // Explicitly set isDeleted to false for new knocks
      });
    }

    // 12. Update host info with knock ID
    if (hostInfoDoc.exists) {
      transaction.update(hostInfoRef, {
        pendingKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
        pendingCount: admin.firestore.FieldValue.increment(1),
        knockerIDs: admin.firestore.FieldValue.arrayUnion(...validMembers.map((m: KnockMember) => m.userId))
      });
    }

    // 13. Update each valid member's private data
    for (const member of validMembers) {
      const userPrivateRef = db.collection("users").doc(member.userId).collection("private").doc("data");
      transaction.update(userPrivateRef, {
        knockedEventIDs: admin.firestore.FieldValue.arrayUnion(eventId)
      });
    }



    // 15. Remove from user's forming knocks if needed (using map structure)
    if (shouldRemoveFromFormingKnocks) {
      transaction.update(userPrivateDataRef, {
        [`formingKnocks.${eventId}`]: admin.firestore.FieldValue.delete()
      });
    }

    logger.info(`Knock sent successfully by user ${userId} to event ${eventId} with ${validMembers.length} member(s)`);
  });

  if (!userProfile || !eventData) {
    throw new HttpsError("internal", "Failed to process user or event data");
  }

  return { 
    success: true, 
    message: `Knock sent successfully with ${finalValidMembers.length} member(s)`,
    knockCreated: true,
    memberCount: finalValidMembers.length,
    isGroupKnock: finalIsGroupKnock
  };
});
