import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";

const db = admin.firestore();

/**
 * Soft delete an event and all related knocks
 * Marks the event and all associated knocks with isDeleted flag
 */
export const deleteEvent = onCall({
  maxInstances: 5,
  memory: "256MiB",
  timeoutSeconds: 30,
  enforceAppCheck: true
}, async (request) => {
  const { eventId, school } = request.data;
  const userId = request.auth?.uid;
  
  if (!userId || !eventId || !school) {
    throw new HttpsError("invalid-argument", "Missing required parameters: eventId, school");
  }

  try {
    // 1. Get event data to check permissions
    const eventRef = db.collection('schools').doc(school).collection('events').doc(eventId);
    const eventDoc = await eventRef.get();
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", "Event not found");
    }
    
    const eventData = eventDoc.data();
    if (!eventData) {
      throw new HttpsError("internal", "Event data is corrupted");
    }

    // 2. Check permissions - only event owner can delete
    if (eventData.createdBy !== userId) {
      throw new HttpsError("permission-denied", "You do not have permission to delete this event. Only the event creator can delete events.");
    }

    // 3. Check if event is already deleted
    if (eventData.isDeleted) {
      throw new HttpsError("failed-precondition", "Event is already deleted.");
    }

    // 4. Soft delete the event (at main document level)
    await eventRef.update({
      isDeleted: true,
      deletedAt: admin.firestore.Timestamp.now(),
      deletedBy: userId
    });
    
    console.log(`🗑️ Soft deleted event: ${eventId} by user: ${userId}`);

    // 5. Soft delete ALL related knocks (all statuses)
    const allKnocksQuery = db.collection('knocks').where('eventId', '==', eventId);
    const knocksSnapshot = await allKnocksQuery.get();
    
    if (!knocksSnapshot.empty) {
      const batch = db.batch();
      knocksSnapshot.docs.forEach(doc => {
        batch.update(doc.ref, {
          isDeleted: true,
          deletedAt: admin.firestore.Timestamp.now(),
          deletedBy: userId
        });
      });
      await batch.commit();
      
      console.log(`🗑️ Soft deleted ${knocksSnapshot.docs.length} knocks for event ${eventId}`);
    }

    // 6. Clean up event owner's sent co-host invitations
    const eventOwnerRef = db.collection('users').doc(eventData.createdBy).collection('private').doc('data');
    const ownerData = await eventOwnerRef.get();
    
    if (ownerData.exists) {
      const ownerDataContent = ownerData.data();
      const sentInvitations = ownerDataContent?.sentCoHostInvitations || [];
      const invitationsForThisEvent = sentInvitations.filter(
        (inv: any) => inv.eventId === eventId
      );
      
      if (invitationsForThisEvent.length > 0) {
        await eventOwnerRef.update({
          sentCoHostInvitations: admin.firestore.FieldValue.arrayRemove(...invitationsForThisEvent)
        });
        
        console.log(`🗑️ Cleaned up ${invitationsForThisEvent.length} co-host invitations`);
      }
    }

    return { 
      success: true, 
      message: "Event and all related data soft deleted successfully",
      deletedEventId: eventId,
      deletedKnocksCount: knocksSnapshot.docs.length
    };

  } catch (error) {
    console.error('Error in deleteEvent:', error);
    
    // If it's already an HttpsError, re-throw it
    if (error instanceof HttpsError) {
      throw error;
    }
    
    // For other errors, convert to HttpsError
    throw new HttpsError("internal", "Failed to delete event");
  }
});


