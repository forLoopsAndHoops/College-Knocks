import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import { logger } from "firebase-functions";
// Types for better type safety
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

// Accept knock cloud function
export const acceptKnock = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;

  // Validate request data
  if (!data.knockId || typeof data.knockId !== 'string') {
    throw new HttpsError("invalid-argument", "Knock ID is required");
  }

  const knockId = data.knockId;
  const db = admin.firestore();

  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get the knock data from the knocks collection
    const knockRef = db.collection("knocks").doc(knockId);
    const knockDoc = await transaction.get(knockRef);
    
    if (!knockDoc.exists) {
      throw new HttpsError("not-found", "Knock not found");
    }

    const knockData = knockDoc.data();
    if (!knockData) {
      throw new HttpsError("internal", "Knock data is corrupted");
    }

    const eventId = knockData.eventId;

    // 2. Check if the proposed action is allowed for the current status
    const currentStatus = knockData.status;
    if (currentStatus !== 'pending' && currentStatus !== 'waitlisted') {
      throw new HttpsError("failed-precondition", "Proposed action is not allowed");
    }

    // 3. Get user's school
    const userPublicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
    const userProfileDoc = await transaction.get(userPublicProfileRef);
    
    if (!userProfileDoc.exists) {
      throw new HttpsError("not-found", "User profile not found");
    }
    
    const userProfile = userProfileDoc.data();
    if (!userProfile?.school) {
      throw new HttpsError("failed-precondition", "User must have a school set");
    }

    // 4. Verify user is the event creator
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }
    
    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot process knock for a deleted event");
    }
    
    if (!eventData?.createdBy || eventData.createdBy !== userId) {
      throw new HttpsError("permission-denied", "Only event creators can perform this action");
    }

    // 5. Get event's host/info
    const hostInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("host").doc("info");
    const hostInfoDoc = await transaction.get(hostInfoRef);
    
    // 5. Get event's attending/info
    const attendingInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("attending").doc("info");
    const attendingInfoDoc = await transaction.get(attendingInfoRef);
    
    // 6. Check if knock group exists (read before writes)
    const knockGroupRef = db.collection("knockGroups").doc(knockId);
    const knockGroupDoc = await transaction.get(knockGroupRef);
    
    // 7. Filter out deleted users from knock members
    const validMembers = await filterDeletedUsers(transaction, knockData.members, db);
    
    if (validMembers.length === 0) {
      throw new HttpsError("failed-precondition", "No valid members in knock group");
    }
    
    // --- ALL WRITES AFTER READS ---
    
    // 8. Update event's host/info
    let isPending = false;
    let isWaitlisted = false;
    
    if (hostInfoDoc.exists) {
      const hostInfo = hostInfoDoc.data() as HostEventInfo;
      const pendingKnockIds = hostInfo?.pendingKnockIds || [];
      const waitlistedKnockIds = hostInfo?.waitlistedKnockIds || [];
      
      // Check if knock is pending or waitlisted
      isPending = pendingKnockIds.includes(knockId);
      isWaitlisted = waitlistedKnockIds.includes(knockId);
      
      if (isPending) {
        // Remove from pending knock IDs
        const updatedPendingKnockIds = pendingKnockIds.filter((id: string) => id !== knockId);
        
        transaction.update(hostInfoRef, {
          pendingKnockIds: updatedPendingKnockIds,
          acceptedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          pendingCount: admin.firestore.FieldValue.increment(-1),
          acceptedCount: admin.firestore.FieldValue.increment(1)
        });
      } else if (isWaitlisted) {
        // Remove from waitlisted knock IDs
        const updatedWaitlistedKnockIds = waitlistedKnockIds.filter((id: string) => id !== knockId);
        
        transaction.update(hostInfoRef, {
          waitlistedKnockIds: updatedWaitlistedKnockIds,
          acceptedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          waitlistedCount: admin.firestore.FieldValue.increment(-1),
          acceptedCount: admin.firestore.FieldValue.increment(1)
        });
      } else {
        // Knock is already accepted, just add to accepted (shouldn't happen due to status check)
        transaction.update(hostInfoRef, {
          acceptedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          acceptedCount: admin.firestore.FieldValue.increment(1)
        });
      }
    }

    // 9. Update knock document status
    transaction.update(knockRef, {
      status: "accepted",
      updatedAt: admin.firestore.Timestamp.now()
    });

    // 10. Add event to each accepted member's eventsAccepted array
    for (const member of validMembers) {
      const memberPrivateRef = db.collection("users").doc(member.userId).collection("private").doc("data");
      transaction.update(memberPrivateRef, {
        eventsAccepted: admin.firestore.FieldValue.arrayUnion(eventId)
      });
    }

    // 11. Add knock members to event's acceptedGuests array
    if (attendingInfoDoc.exists) {
      // Add each knock member to the accepted guests
      const newAcceptedGuests = validMembers.map((member: any) => ({
        userId: member.userId,
        username: member.username
      }));
      
      transaction.update(attendingInfoRef, {
        acceptedGuests: admin.firestore.FieldValue.arrayUnion(...newAcceptedGuests),
        acceptedCount: admin.firestore.FieldValue.increment(validMembers.length)
      });
    }

    // 12. Update knock group status if it exists
    if (knockGroupDoc.exists) {
      const knockGroupData = knockGroupDoc.data();
      if (knockGroupData && knockGroupData.knockId === knockId) {
        transaction.update(knockGroupRef, {
          status: "accepted",
          acceptedAt: admin.firestore.Timestamp.now()
        });
      }
    }

    logger.info(`Knock ${knockId} accepted by host ${userId} for event ${eventId} with ${validMembers.length} valid members`);
  });

  return { 
    success: true, 
    message: "Knock accepted successfully" 
  };
});

// Reject knock cloud function
export const rejectKnock = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;

  // Validate request data
  if (!data.knockId || typeof data.knockId !== 'string') {
    throw new HttpsError("invalid-argument", "Knock ID is required");
  }

  const knockId = data.knockId;
  const db = admin.firestore();

  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get the knock data from the knocks collection
    const knockRef = db.collection("knocks").doc(knockId);
    const knockDoc = await transaction.get(knockRef);
    
    if (!knockDoc.exists) {
      throw new HttpsError("not-found", "Knock not found");
    }

    const knockData = knockDoc.data();
    if (!knockData) {
      throw new HttpsError("internal", "Knock data is corrupted");
    }

    const eventId = knockData.eventId;

    // 2. Check if the proposed action is allowed for the current status
    const currentStatus = knockData.status;
    if (currentStatus !== 'pending' && currentStatus !== 'accepted' && currentStatus !== 'waitlisted') {
      throw new HttpsError("failed-precondition", "Proposed action is not allowed");
    }

    // 3. Get user's school
    const userPublicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
    const userProfileDoc = await transaction.get(userPublicProfileRef);
    
    if (!userProfileDoc.exists) {
      throw new HttpsError("not-found", "User profile not found");
    }
    
    const userProfile = userProfileDoc.data();
    if (!userProfile?.school) {
      throw new HttpsError("failed-precondition", "User must have a school set");
    }

    // 4. Verify user is the event creator
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }
    
    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot process knock for a deleted event");
    }
    
    if (!eventData?.createdBy || eventData.createdBy !== userId) {
      throw new HttpsError("permission-denied", "Only event creators can perform this action");
    }

    // 5. Get event's host/info
    const hostInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("host").doc("info");
    const hostInfoDoc = await transaction.get(hostInfoRef);
    
    // 6. Get event's attending/info (for accepted knock rejection)
    const attendingInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("attending").doc("info");
    const attendingInfoDoc = await transaction.get(attendingInfoRef);
    
    // 7. Check if knock group exists (read before writes)
    const knockGroupRef = db.collection("knockGroups").doc(knockId);
    const knockGroupDoc = await transaction.get(knockGroupRef);
    
    // 8. Filter out deleted users from knock members
    const validMembers = await filterDeletedUsers(transaction, knockData.members, db);
    
    // --- ALL WRITES AFTER READS ---
    
    let isPending = false;
    let isWaitlisted = false;
    let isAccepted = false;
    
    if (hostInfoDoc.exists) {
      const hostInfo = hostInfoDoc.data() as HostEventInfo;
      const pendingKnockIds = hostInfo?.pendingKnockIds || [];
      const waitlistedKnockIds = hostInfo?.waitlistedKnockIds || [];
      const acceptedKnockIds = hostInfo?.acceptedKnockIds || [];
      
      // Check current knock status
      isPending = pendingKnockIds.includes(knockId);
      isWaitlisted = waitlistedKnockIds.includes(knockId);
      isAccepted = acceptedKnockIds.includes(knockId);
      
      if (isPending) {
        // Scenario 1: Rejecting a pending knock
        const updatedPendingKnockIds = pendingKnockIds.filter((id: string) => id !== knockId);
        
        transaction.update(hostInfoRef, {
          pendingKnockIds: updatedPendingKnockIds,
          rejectedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          pendingCount: admin.firestore.FieldValue.increment(-1),
          rejectedCount: admin.firestore.FieldValue.increment(1)
        });
      } else if (isWaitlisted) {
        // Scenario 2: Rejecting a waitlisted knock
        const updatedWaitlistedKnockIds = waitlistedKnockIds.filter((id: string) => id !== knockId);
        
        transaction.update(hostInfoRef, {
          waitlistedKnockIds: updatedWaitlistedKnockIds,
          rejectedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          waitlistedCount: admin.firestore.FieldValue.increment(-1),
          rejectedCount: admin.firestore.FieldValue.increment(1)
        });
      } else if (isAccepted) {
        // Scenario 3: Rejecting an accepted knock (most complex)
        const updatedAcceptedKnockIds = acceptedKnockIds.filter((id: string) => id !== knockId);
        
        transaction.update(hostInfoRef, {
          acceptedKnockIds: updatedAcceptedKnockIds,
          rejectedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
          acceptedCount: admin.firestore.FieldValue.increment(-1),
          rejectedCount: admin.firestore.FieldValue.increment(1)
        });
      }
    }

    // Update knock document status
    transaction.update(knockRef, {
      status: "rejected",
      updatedAt: admin.firestore.Timestamp.now()
    });

    // Handle accepted knock rejection (remove attendees and update user data)
    if (isAccepted) {
      // Remove knock members from event's acceptedGuests array
      if (attendingInfoDoc.exists) {
        const attendingInfo = attendingInfoDoc.data();
        const acceptedGuests = attendingInfo?.acceptedGuests || [];
        
        // Remove the knock members from acceptedGuests
        const validMemberIds = validMembers.map((member: any) => member.userId);
        const updatedAcceptedGuests = acceptedGuests.filter((guest: any) => !validMemberIds.includes(guest.userId));
        
        transaction.update(attendingInfoRef, {
          acceptedGuests: updatedAcceptedGuests,
          acceptedCount: admin.firestore.FieldValue.increment(-validMembers.length)
        });
      }
      
      // Remove event from each knock member's eventsAccepted array
      for (const member of validMembers) {
        const memberPrivateRef = db.collection("users").doc(member.userId).collection("private").doc("data");
        transaction.update(memberPrivateRef, {
          eventsAccepted: admin.firestore.FieldValue.arrayRemove(eventId)
        });
      }
    }

    // Update knock group status if it exists
    
    if (knockGroupDoc.exists) {
      const knockGroupData = knockGroupDoc.data();
      if (knockGroupData && knockGroupData.knockId === knockId) {
        transaction.update(knockGroupRef, {
          status: "rejected",
          rejectedAt: admin.firestore.Timestamp.now()
        });
      }
    }



    logger.info(`Knock ${knockId} rejected by host ${userId} for event ${eventId} with ${validMembers.length} valid members`);
  });

  return { 
    success: true, 
    message: "Knock rejected successfully" 
  };
});

// Waitlist knock cloud function
export const waitlistKnock = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated");
  }

  const { data } = request;
  const userId = request.auth.uid;

  // Validate request data
  if (!data.knockId || typeof data.knockId !== 'string') {
    throw new HttpsError("invalid-argument", "Knock ID is required");
  }

  const knockId = data.knockId;
  const db = admin.firestore();

  await db.runTransaction(async (transaction) => {
    // --- ALL READS FIRST ---
    
    // 1. Get the knock data from the knocks collection
    const knockRef = db.collection("knocks").doc(knockId);
    const knockDoc = await transaction.get(knockRef);
    
    if (!knockDoc.exists) {
      throw new HttpsError("not-found", "Knock not found");
    }

    const knockData = knockDoc.data();
    if (!knockData) {
      throw new HttpsError("internal", "Knock data is corrupted");
    }

    const eventId = knockData.eventId;

    // 2. Check if the proposed action is allowed for the current status
    const currentStatus = knockData.status;
    if (currentStatus !== 'pending') {
      throw new HttpsError("failed-precondition", "Proposed action is not allowed");
    }

    // 3. Get user's school
    const userPublicProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
    const userProfileDoc = await transaction.get(userPublicProfileRef);
    
    if (!userProfileDoc.exists) {
      throw new HttpsError("not-found", "User profile not found");
    }
    
    const userProfile = userProfileDoc.data();
    if (!userProfile?.school) {
      throw new HttpsError("failed-precondition", "User must have a school set");
    }

    // 4. Verify user is the event creator
    const eventRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId);
    const eventDoc = await transaction.get(eventRef);
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }
    
    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("failed-precondition", "Cannot process knock for a deleted event");
    }
    
    if (!eventData?.createdBy || eventData.createdBy !== userId) {
      throw new HttpsError("permission-denied", "Only event creators can perform this action");
    }

    // 5. Get event's host/info
    const hostInfoRef = db.collection("schools").doc(userProfile.school).collection("events").doc(eventId).collection("host").doc("info");
    const hostInfoDoc = await transaction.get(hostInfoRef);
    
    // 6. Check if knock group exists (read before writes)
    const knockGroupRef = db.collection("knockGroups").doc(knockId);
    const knockGroupDoc = await transaction.get(knockGroupRef);
    
    // 7. Filter out deleted users from knock members
    const validMembers = await filterDeletedUsers(transaction, knockData.members, db);
    
    // --- ALL WRITES AFTER READS ---
    
    if (hostInfoDoc.exists) {
      const hostInfo = hostInfoDoc.data() as HostEventInfo;
      const pendingKnockIds = hostInfo?.pendingKnockIds || [];
      
      // Remove from pending knock IDs
      const updatedPendingKnockIds = pendingKnockIds.filter((id: string) => id !== knockId);
      
      transaction.update(hostInfoRef, {
        pendingKnockIds: updatedPendingKnockIds,
        waitlistedKnockIds: admin.firestore.FieldValue.arrayUnion(knockId),
        pendingCount: admin.firestore.FieldValue.increment(-1),
        waitlistedCount: admin.firestore.FieldValue.increment(1)
      });
    }

    // Update knock document status
    transaction.update(knockRef, {
      status: "waitlisted",
      updatedAt: admin.firestore.Timestamp.now()
    });

    // Update knock group status if it exists
    if (knockGroupDoc.exists) {
      const knockGroupData = knockGroupDoc.data();
      if (knockGroupData && knockGroupData.knockId === knockId) {
        transaction.update(knockGroupRef, {
          status: "waitlisted",
          waitlistedAt: admin.firestore.Timestamp.now()
        });
      }
    }

    logger.info(`Knock ${knockId} waitlisted by host ${userId} for event ${eventId} with ${validMembers.length} valid members`);
  });

  return { 
    success: true, 
    message: "Knock waitlisted successfully" 
  };
});
