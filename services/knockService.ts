/**
 * Knock Service
 * Handles knock system operations (client-side read operations)
 */

import { getFirestore, collection, doc, getDoc, getDocs, query, where } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';

const db = getFirestore();
const auth = getAuth();

// Get user's knock status for an event
export const getUserKnockStatus = async (eventId: string) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userId = user.uid;

    // Get user's public profile to find their school
    const userProfileDoc = await getDoc(doc(db, 'users', userId, 'public', 'profile'));
    if (!userProfileDoc.exists()) {
      throw new Error('User profile not found');
    }

    const userProfile = userProfileDoc.data();
    const userSchool = userProfile.school;
    if (!userSchool) {
      throw new Error('User must have a school set');
    }

    // Check if event exists and is not deleted
    const eventMainDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId));
    if (!eventMainDoc.exists()) {
      throw new Error('Event not found');
    }
    
    const eventMainData = eventMainDoc.data();
    if (eventMainData?.isDeleted) {
      throw new Error('Event has been deleted');
    }
    
    const eventDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
    if (!eventDoc.exists()) {
      throw new Error('Event not found');
    }

    // Check host info to see if user has knocked
    const hostInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'host', 'info'));
    if (!hostInfoDoc.exists()) {
      return {
        hasKnocked: false,
        knockStatus: null,
        knockGroup: null,
      };
    }

    const hostInfo = hostInfoDoc.data();
    const knockerIDs = hostInfo.knockerIDs || [];
    
    // Check if user has knocked
    if (!knockerIDs.includes(userId)) {
      return {
        hasKnocked: false,
        knockStatus: null,
        knockGroup: null,
      };
    }

    // Find user's knock status by checking the knock IDs arrays
    let userKnockStatus = 'pending';
    let userKnockData = null;

    if (hostInfo) {
      // Check pending knock IDs
      const pendingKnockIds = hostInfo.pendingKnockIds || [];
      const acceptedKnockIds = hostInfo.acceptedKnockIds || [];
      const waitlistedKnockIds = hostInfo.waitlistedKnockIds || [];
      const rejectedKnockIds = hostInfo.rejectedKnockIds || [];

      // Find which knock array contains the user's knock
      // We need to query the knocks collection to find the user's knock (excluding deleted knocks)
      const knocksQuery = query(
        collection(db, 'knocks'),
        where('eventId', '==', eventId),
        where('members', 'array-contains', { userId: userId }),
        where('isDeleted', '==', false)
      );
      
      const knocksSnapshot = await getDocs(knocksQuery);
      if (!knocksSnapshot.empty) {
        const knockDoc = knocksSnapshot.docs[0];
        const userKnockId = knockDoc.id;
        userKnockData = knockDoc.data();
        
        // Determine status based on which array contains the knock ID
        if (pendingKnockIds.includes(userKnockId)) {
          userKnockStatus = 'pending';
        } else if (acceptedKnockIds.includes(userKnockId)) {
          userKnockStatus = 'accepted';
        } else if (waitlistedKnockIds.includes(userKnockId)) {
          userKnockStatus = 'waitlisted';
        } else if (rejectedKnockIds.includes(userKnockId)) {
          userKnockStatus = 'rejected';
        }
      }
    }

    return {
      hasKnocked: true,
      knockStatus: userKnockStatus,
      knockGroup: userKnockData,
    };
  } catch (error) {
    console.error('Error getting user knock status:', error);
    throw error;
  }
};
