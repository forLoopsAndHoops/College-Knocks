import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";

const db = admin.firestore();

/**
 * Soft delete a user profile and all related data
 * Performs cascading soft delete in the following order:
 * 1. Mark user profile as deleted
 * 2. Soft delete all events created by the user
 * 3. Soft delete all knocks initiated by the user
 * 4. Soft delete all knocks on events owned by the user
 */
export const deleteUserProfile = onCall({
  maxInstances: 3,
  memory: "512MiB",
  timeoutSeconds: 60,
  enforceAppCheck: true
}, async (request) => {
  const userId = request.auth?.uid;
  
  if (!userId) {
    throw new HttpsError("unauthenticated", "User must be authenticated to delete profile");
  }

  try {
    console.log(`🗑️ Starting user profile deletion for user: ${userId}`);

    // 1. Get user's school for event queries
    const userProfileRef = db.collection('users').doc(userId).collection('public').doc('profile');
    const userProfileDoc = await userProfileRef.get();
    
    if (!userProfileDoc.exists) {
      throw new HttpsError("not-found", "User profile not found");
    }
    
    const userProfile = userProfileDoc.data();
    if (!userProfile?.school) {
      throw new HttpsError("failed-precondition", "User must have a school set");
    }

    const userSchool = userProfile.school;
    const deletionTimestamp = admin.firestore.Timestamp.now();
    const deletionData = {
      isDeleted: true,
      deletedAt: deletionTimestamp,
      deletedBy: userId
    };

    // 2. Mark user profile as deleted
    await userProfileRef.update(deletionData);
    console.log(`✅ Marked user profile as deleted: ${userId}`);

    // 3. Find and soft delete all events created by the user
    const userEventsQuery = db.collection('schools').doc(userSchool).collection('events')
      .where('createdBy', '==', userId);
    const userEventsSnapshot = await userEventsQuery.get();
    
    let deletedEventsCount = 0;
    if (!userEventsSnapshot.empty) {
      const eventsBatch = db.batch();
      userEventsSnapshot.docs.forEach(doc => {
        eventsBatch.update(doc.ref, deletionData);
      });
      await eventsBatch.commit();
      deletedEventsCount = userEventsSnapshot.docs.length;
      console.log(`✅ Soft deleted ${deletedEventsCount} events created by user: ${userId}`);
    }

    // 4. Find and soft delete all knocks initiated by the user
    const userKnocksQuery = db.collection('knocks').where('knockerId', '==', userId);
    const userKnocksSnapshot = await userKnocksQuery.get();
    
    let deletedUserKnocksCount = 0;
    if (!userKnocksSnapshot.empty) {
      const userKnocksBatch = db.batch();
      userKnocksSnapshot.docs.forEach(doc => {
        userKnocksBatch.update(doc.ref, deletionData);
      });
      await userKnocksBatch.commit();
      deletedUserKnocksCount = userKnocksSnapshot.docs.length;
      console.log(`✅ Soft deleted ${deletedUserKnocksCount} knocks initiated by user: ${userId}`);
    }

    // 5. Find and soft delete all knocks on events owned by the user
    let deletedEventKnocksCount = 0;
    if (deletedEventsCount > 0) {
      // Get the event IDs that were just deleted
      const deletedEventIds = userEventsSnapshot.docs.map(doc => doc.id);
      
      // Handle Firestore 'in' operator limitation (max 10 elements)
      // Split event IDs into chunks of 10 and process each chunk
      const chunkSize = 10;
      const eventIdChunks = [];
      
      for (let i = 0; i < deletedEventIds.length; i += chunkSize) {
        eventIdChunks.push(deletedEventIds.slice(i, i + chunkSize));
      }
      
      console.log(`📦 Processing ${deletedEventIds.length} events in ${eventIdChunks.length} chunks`);
      
      // Process each chunk of event IDs
      for (const eventIdChunk of eventIdChunks) {
        const eventKnocksQuery = db.collection('knocks').where('eventId', 'in', eventIdChunk);
        const eventKnocksSnapshot = await eventKnocksQuery.get();
        
        if (!eventKnocksSnapshot.empty) {
          const eventKnocksBatch = db.batch();
          eventKnocksSnapshot.docs.forEach(doc => {
            eventKnocksBatch.update(doc.ref, deletionData);
          });
          await eventKnocksBatch.commit();
          deletedEventKnocksCount += eventKnocksSnapshot.docs.length;
          console.log(`✅ Soft deleted ${eventKnocksSnapshot.docs.length} knocks for chunk of ${eventIdChunk.length} events`);
        }
      }
      
      if (deletedEventKnocksCount > 0) {
        console.log(`✅ Total: Soft deleted ${deletedEventKnocksCount} knocks on events owned by user: ${userId}`);
      }
    }


    return {
      success: true,
      message: "User profile and all related data soft deleted successfully",
      deletedUserId: userId,
      deletedEventsCount,
      deletedUserKnocksCount,
      deletedEventKnocksCount,
      totalDeletedKnocks: deletedUserKnocksCount + deletedEventKnocksCount
    };

  } catch (error) {
    console.error('Error in deleteUserProfile:', error);
    
    // If it's already an HttpsError, re-throw it
    if (error instanceof HttpsError) {
      throw error;
    }
    
    // For other errors, convert to HttpsError
    throw new HttpsError("internal", "Failed to delete user profile");
  }
});
