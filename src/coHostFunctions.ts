/**
 * Co-Host System Cloud Functions
 * Handles co-host invitation system
 */

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { Timestamp, FieldValue } from "firebase-admin/firestore";

// Get Firebase Admin SDK instances
const db = admin.firestore();

// Helper function to check rate limit (read-only)
const checkRateLimitRead = async (transaction: any, userId: string, actionType: string, count: number, windowMs: number) => {
  const rateLimitRef = db.collection('rateLimits').doc(userId);
  const now = Timestamp.now();
  const cutoffMs = now.toMillis() - windowMs;

  const rateLimitDoc = await transaction.get(rateLimitRef);
  const rateLimitData = rateLimitDoc.exists ? rateLimitDoc.data() : {};

  const actions = rateLimitData[actionType] || [];
  
  // Filter out actions older than the window
  const recentActions = actions.filter((timestamp: any) => {
    const timestampMs = timestamp instanceof Timestamp ? timestamp.toMillis() : timestamp;
    return timestampMs >= cutoffMs;
  });

  return {
    isRateLimited: recentActions.length >= count,
    rateLimitRef,
    updatedActions: [...recentActions, now]
  };
};

// Invite Co-Host Cloud Function
export const inviteCoHost = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to invite co-hosts");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId || !data.toUserId) {
      throw new HttpsError("invalid-argument", "Event ID and target user ID are required");
    }

    const { eventId, toUserId } = data;

    // Use a transaction to perform atomic operations
    await db.runTransaction(async (transaction) => {
      // ===== ALL READS FIRST =====
      
      // Check rate limit (read-only)
      const rateLimitResult = await checkRateLimitRead(transaction, userId, "inviteCoHost", 10, 24 * 60 * 60 * 1000);
      if (rateLimitResult.isRateLimited) {
        throw new HttpsError("resource-exhausted", "Rate limit exceeded. You can send a maximum of 10 co-host invitations per 24 hours.");
      }

      // Get event creator's profile to get their school
      const eventCreatorProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const eventCreatorProfileDoc = await transaction.get(eventCreatorProfileRef);
      
      if (!eventCreatorProfileDoc.exists) {
        throw new HttpsError("not-found", "Event creator profile not found");
      }

      const eventCreatorData = eventCreatorProfileDoc.data();
      const userSchool = eventCreatorData?.school;

      if (!userSchool) {
        throw new HttpsError("failed-precondition", "Event creator must have a school set");
      }

      // Verify the event exists, is not deleted, and user is the creator
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot invite co-hosts to a deleted event");
      }
      
      if (eventData?.createdBy !== userId) {
        throw new HttpsError("permission-denied", "Only the event creator can invite co-hosts");
      }

      // Get event public info for title
      const eventPublicRef = eventRef.collection("public").doc("info");
      const eventPublicDoc = await transaction.get(eventPublicRef);
      
      if (!eventPublicDoc.exists) {
        throw new HttpsError("not-found", "Event public info not found");
      }

      const eventPublicData = eventPublicDoc.data();
      const eventTitle = eventPublicData?.title || "Untitled Event";

      // Check if user is already a co-host
      const currentCoHosts = eventPublicData?.coHosts || [];
      if (currentCoHosts.includes(toUserId)) {
        throw new HttpsError("already-exists", "User is already a co-host for this event");
      }

      // Get target user's profile
      const targetUserProfileRef = db.collection("users").doc(toUserId).collection("public").doc("profile");
      const targetUserProfileDoc = await transaction.get(targetUserProfileRef);
      
      if (!targetUserProfileDoc.exists) {
        throw new HttpsError("not-found", "Target user profile not found");
      }

      const targetUserData = targetUserProfileDoc.data();
      if (targetUserData?.school !== userSchool) {
        throw new HttpsError("invalid-argument", "Target user must be from the same school");
      }

      // Check if target user is deleted
      const targetUserMainRef = db.collection("users").doc(toUserId);
      const targetUserMainDoc = await transaction.get(targetUserMainRef);
      
      if (!targetUserMainDoc.exists) {
        throw new HttpsError("not-found", "Target user not found");
      }
      
      const targetUserMainData = targetUserMainDoc.data();
      if (targetUserMainData?.isDeleted) {
        throw new HttpsError("permission-denied", "Cannot invite deleted user as co-host");
      }

      // Get event creator's username
      const eventCreatorUsername = eventCreatorData?.username || "Unknown User";

      // ===== ALL WRITES AFTER READS =====
      
      // Update rate limit
      transaction.set(rateLimitResult.rateLimitRef, { 
        ["inviteCoHost"]: rateLimitResult.updatedActions 
      }, { merge: true });

      // Create co-host invitation
      const coHostInvitation: any = {
        eventId: eventId,
        eventTitle: eventTitle,
        fromUserId: userId,
        fromUsername: eventCreatorUsername,
        toUserId: toUserId,
        timestamp: Timestamp.now(),
        status: 'pending'
      };

      // Add invitation to target user's coHostInvitations array
      const targetUserPrivateRef = db.collection("users").doc(toUserId).collection("private").doc("data");
      transaction.update(targetUserPrivateRef, {
        coHostInvitations: FieldValue.arrayUnion(coHostInvitation)
      });

      // Add invitation to event creator's sentCoHostInvitations array
      const eventCreatorPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");
      transaction.update(eventCreatorPrivateRef, {
        sentCoHostInvitations: FieldValue.arrayUnion(coHostInvitation)
      });
    });

    logger.info(`Co-host invitation sent from ${userId} to ${toUserId} for event ${eventId}`);

    return {
      success: true,
      message: "Co-host invitation sent successfully"
    };

  } catch (error: unknown) {
    logger.error("Error inviting co-host:", error);
    
    if (error instanceof HttpsError) {
      throw error;
    }
    
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to invite co-host: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to invite co-host: ${String(error)}`);
    }
  }
});

// Accept Co-Host Invitation Cloud Function
export const acceptCoHostInvite = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to accept co-host invitations");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId || !data.fromUserId) {
      throw new HttpsError("invalid-argument", "Event ID and inviter user ID are required");
    }

    const { eventId, fromUserId } = data;

    // Use a transaction to perform atomic operations
    await db.runTransaction(async (transaction) => {
      // ===== ALL READS FIRST =====
      
      // Get user's profile to get their school
      const userProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const userProfileDoc = await transaction.get(userProfileRef);
      
      if (!userProfileDoc.exists) {
        throw new HttpsError("not-found", "User profile not found");
      }

      const userData = userProfileDoc.data();
      const userSchool = userData?.school;

      if (!userSchool) {
        throw new HttpsError("failed-precondition", "User must have a school set");
      }

      // Get user's private data to find the invitation
      const userPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");
      const userPrivateDoc = await transaction.get(userPrivateRef);
      
      if (!userPrivateDoc.exists) {
        throw new HttpsError("not-found", "User private data not found");
      }

      const userPrivateData = userPrivateDoc.data();
      const coHostInvitations = userPrivateData?.coHostInvitations || [];

      // Find the specific invitation
      const invitationIndex = coHostInvitations.findIndex((invitation: any) => 
        invitation.eventId === eventId && 
        invitation.fromUserId === fromUserId && 
        invitation.status === 'pending'
      );

      if (invitationIndex === -1) {
        throw new HttpsError("not-found", "Co-host invitation not found or already processed");
      }

      // Verify the event exists and is not deleted
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot accept co-host invitation for a deleted event");
      }

      // Get event creator's sentCoHostInvitations array
      const eventCreatorPrivateRef = db.collection("users").doc(fromUserId).collection("private").doc("data");
      const eventCreatorPrivateDoc = await transaction.get(eventCreatorPrivateRef);
      
      let sentCoHostInvitations: any[] = [];
      let sentInvitationIndex = -1;
      
      if (eventCreatorPrivateDoc.exists) {
        const eventCreatorPrivateData = eventCreatorPrivateDoc.data();
        sentCoHostInvitations = eventCreatorPrivateData?.sentCoHostInvitations || [];
        
        sentInvitationIndex = sentCoHostInvitations.findIndex((invitation: any) => 
          invitation.eventId === eventId && 
          invitation.fromUserId === fromUserId
        );
      }

      // ===== ALL WRITES AFTER READS =====
      
      // Remove the invitation from coHostInvitations array
      const updatedInvitations = coHostInvitations.filter((_: any, index: number) => index !== invitationIndex);

      // Add event to cohostedEvents array for easy access
      const cohostedEvent = {
        eventId: eventId,
        eventTitle: coHostInvitations[invitationIndex].eventTitle
      };

      transaction.update(userPrivateRef, {
        coHostInvitations: updatedInvitations,
        cohostedEvents: FieldValue.arrayUnion(cohostedEvent)
      });

      // Update event creator's sentCoHostInvitations array if invitation exists
      if (sentInvitationIndex !== -1) {
        const updatedSentInvitations = sentCoHostInvitations.filter((_: any, index: number) => index !== sentInvitationIndex);
        
        transaction.update(eventCreatorPrivateRef, {
          sentCoHostInvitations: updatedSentInvitations
        });
      }

      // Add user as co-host to the event
      const eventRefForUpdate = db.collection("schools").doc(userSchool).collection("events").doc(eventId);
      const eventPublicRef = eventRefForUpdate.collection("public").doc("info");
      
      transaction.update(eventPublicRef, {
        coHosts: FieldValue.arrayUnion(userId),
        coHostCount: FieldValue.increment(1)
      });
    });

    logger.info(`Co-host invitation accepted by ${userId} for event ${eventId}`);

    return {
      success: true,
      message: "Co-host invitation accepted successfully"
    };

  } catch (error: unknown) {
    logger.error("Error accepting co-host invitation:", error);
    
    if (error instanceof HttpsError) {
      throw error;
    }
    
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to accept co-host invitation: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to accept co-host invitation: ${String(error)}`);
    }
  }
});

// Reject Co-Host Invitation Cloud Function
export const rejectCoHostInvite = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to reject co-host invitations");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId || !data.fromUserId) {
      throw new HttpsError("invalid-argument", "Event ID and inviter user ID are required");
    }

    const { eventId, fromUserId } = data;

    // Use a transaction to perform atomic operations
    await db.runTransaction(async (transaction) => {
      // ===== ALL READS FIRST =====
      
      // Get user's private data to find the invitation
      const userPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");
      const userPrivateDoc = await transaction.get(userPrivateRef);
      
      if (!userPrivateDoc.exists) {
        throw new HttpsError("not-found", "User private data not found");
      }

      const userPrivateData = userPrivateDoc.data();
      const coHostInvitations = userPrivateData?.coHostInvitations || [];

      // Find the specific invitation
      const invitationIndex = coHostInvitations.findIndex((invitation: any) => 
        invitation.eventId === eventId && 
        invitation.fromUserId === fromUserId && 
        invitation.status === 'pending'
      );

      if (invitationIndex === -1) {
        throw new HttpsError("not-found", "Co-host invitation not found or already processed");
      }

      // Get user's profile to get their school
      const userProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const userProfileDoc = await transaction.get(userProfileRef);
      
      if (!userProfileDoc.exists) {
        throw new HttpsError("not-found", "User profile not found");
      }

      const userData = userProfileDoc.data();
      const userSchool = userData?.school;

      if (!userSchool) {
        throw new HttpsError("failed-precondition", "User must have a school set");
      }

      // Verify the event exists and is not deleted
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.isDeleted) {
        throw new HttpsError("failed-precondition", "Cannot reject co-host invitation for a deleted event");
      }

      // Get event creator's sentCoHostInvitations array
      const eventCreatorPrivateRef = db.collection("users").doc(fromUserId).collection("private").doc("data");
      const eventCreatorPrivateDoc = await transaction.get(eventCreatorPrivateRef);
      
      let sentCoHostInvitations: any[] = [];
      let sentInvitationIndex = -1;
      
      if (eventCreatorPrivateDoc.exists) {
        const eventCreatorPrivateData = eventCreatorPrivateDoc.data();
        sentCoHostInvitations = eventCreatorPrivateData?.sentCoHostInvitations || [];
        
        sentInvitationIndex = sentCoHostInvitations.findIndex((invitation: any) => 
          invitation.eventId === eventId && 
          invitation.fromUserId === fromUserId
        );
      }

      // ===== ALL WRITES AFTER READS =====
      
      // Remove the invitation from coHostInvitations array
      const updatedInvitations = coHostInvitations.filter((_: any, index: number) => index !== invitationIndex);

      transaction.update(userPrivateRef, {
        coHostInvitations: updatedInvitations
      });

      // Update event creator's sentCoHostInvitations array if invitation exists
      if (sentInvitationIndex !== -1) {
        const updatedSentInvitations = sentCoHostInvitations.filter((_: any, index: number) => index !== sentInvitationIndex);
        
        transaction.update(eventCreatorPrivateRef, {
          sentCoHostInvitations: updatedSentInvitations
        });
      }
    });

    logger.info(`Co-host invitation rejected by ${userId} for event ${eventId}`);

    return {
      success: true,
      message: "Co-host invitation rejected successfully"
    };

  } catch (error: unknown) {
    logger.error("Error rejecting co-host invitation:", error);
    
    if (error instanceof HttpsError) {
      throw error;
    }
    
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to reject co-host invitation: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to reject co-host invitation: ${String(error)}`);
    }
  }
});

// Remove Co-Host Cloud Function
export const removeCohost = onCall({
  maxInstances: 10,
  memory: "256MiB",
  timeoutSeconds: 15,
  enforceAppCheck: true
}, async (request) => {
  try {
    // Check if user is authenticated
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "User must be authenticated to remove co-hosts");
    }

    const { data } = request;
    const userId = request.auth.uid;

    // Validate required fields
    if (!data.eventId || !data.cohostUserId) {
      throw new HttpsError("invalid-argument", "Event ID and co-host user ID are required");
    }

    const { eventId, cohostUserId } = data;

    // Use a transaction to perform atomic operations
    await db.runTransaction(async (transaction) => {
      // ===== ALL READS FIRST =====
      
      // Get event creator's profile to get their school
      const eventCreatorProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
      const eventCreatorProfileDoc = await transaction.get(eventCreatorProfileRef);
      
      if (!eventCreatorProfileDoc.exists) {
        throw new HttpsError("not-found", "Event creator profile not found");
      }

      const eventCreatorData = eventCreatorProfileDoc.data();
      const userSchool = eventCreatorData?.school;

      if (!userSchool) {
        throw new HttpsError("failed-precondition", "Event creator must have a school set");
      }

      // Verify the event exists and user is the creator
      const eventRef = db.collection("schools").doc(userSchool).collection("events").doc(eventId);
      const eventDoc = await transaction.get(eventRef);
      
      if (!eventDoc.exists) {
        throw new HttpsError("not-found", "Event not found");
      }

      const eventData = eventDoc.data();
      if (eventData?.createdBy !== userId) {
        throw new HttpsError("permission-denied", "Only the event creator can remove co-hosts");
      }

      // Get event public info to check current co-hosts
      const eventPublicRef = eventRef.collection("public").doc("info");
      const eventPublicDoc = await transaction.get(eventPublicRef);
      
      if (!eventPublicDoc.exists) {
        throw new HttpsError("not-found", "Event public info not found");
      }

      const eventPublicData = eventPublicDoc.data();
      const currentCoHosts = eventPublicData?.coHosts || [];

      // Check if the user is actually a co-host
      if (!currentCoHosts.includes(cohostUserId)) {
        throw new HttpsError("not-found", "User is not a co-host for this event");
      }

      // Get event creator's private data for sent invitations
      const eventCreatorPrivateRef = db.collection("users").doc(userId).collection("private").doc("data");
      const eventCreatorPrivateDoc = await transaction.get(eventCreatorPrivateRef);
      
      let sentCoHostInvitations: any[] = [];
      if (eventCreatorPrivateDoc.exists) {
        const eventCreatorPrivateData = eventCreatorPrivateDoc.data();
        sentCoHostInvitations = eventCreatorPrivateData?.sentCoHostInvitations || [];
      }

      // Get the removed user's private data for co-host invitations
      const removedUserPrivateRef = db.collection("users").doc(cohostUserId).collection("private").doc("data");
      const removedUserPrivateDoc = await transaction.get(removedUserPrivateRef);
      
      let coHostInvitations: any[] = [];
      if (removedUserPrivateDoc.exists) {
        const removedUserPrivateData = removedUserPrivateDoc.data();
        coHostInvitations = removedUserPrivateData?.coHostInvitations || [];
      }

      // ===== ALL WRITES AFTER READS =====
      
      // Remove user from co-hosts array
      transaction.update(eventPublicRef, {
        coHosts: FieldValue.arrayRemove(cohostUserId),
        coHostCount: FieldValue.increment(-1)
      });

      // Update any pending invitations to rejected status in event creator's data
      if (eventCreatorPrivateDoc.exists) {
        const updatedInvitations = sentCoHostInvitations.map((invitation: any) => {
          if (invitation.eventId === eventId && 
              invitation.toUserId === cohostUserId && 
              invitation.status === 'pending') {
            return { ...invitation, status: 'rejected' };
          }
          return invitation;
        });
        
        transaction.update(eventCreatorPrivateRef, {
          sentCoHostInvitations: updatedInvitations
        });
      }

      // Update the removed user's co-host invitations to rejected
      if (removedUserPrivateDoc.exists) {
        const updatedInvitations = coHostInvitations.map((invitation: any) => {
          if (invitation.eventId === eventId && 
              invitation.fromUserId === userId && 
              invitation.status === 'pending') {
            return { ...invitation, status: 'rejected' };
          }
          return invitation;
        });
        
        transaction.update(removedUserPrivateRef, {
          coHostInvitations: updatedInvitations
        });
      }
    });

    logger.info(`Co-host ${cohostUserId} removed from event ${eventId} by ${userId}`);

    return {
      success: true,
      message: "Co-host removed successfully"
    };

  } catch (error: unknown) {
    logger.error("Error removing co-host:", error);
    
    if (error instanceof HttpsError) {
      throw error;
    }
    
    if (error instanceof Error) {
      throw new HttpsError("internal", `Failed to remove co-host: ${error.message}`);
    } else {
      throw new HttpsError("internal", `Failed to remove co-host: ${String(error)}`);
    }
  }
});
