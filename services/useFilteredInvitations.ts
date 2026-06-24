import { useState, useEffect } from 'react';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import { useUserData } from '../context/UserDataContext';
import { CoHostInvitation, GroupKnockRequest } from '../types/type';

export const useFilteredInvitations = () => {
  const [filteredCoHostInvitations, setFilteredCoHostInvitations] = useState<CoHostInvitation[]>([]);
  const [filteredGroupKnockRequests, setFilteredGroupKnockRequests] = useState<GroupKnockRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const { privateData, userId } = useUserData();

  // Get raw invitations from context
  const coHostInvitations = privateData?.coHostInvitations || [];
  const groupKnockRequests = privateData?.groupKnockRequests || [];

  // Filter invitations to exclude those for deleted events
  useEffect(() => {
    const filterInvitations = async () => {
      if (!userId) {
        setFilteredCoHostInvitations([]);
        setFilteredGroupKnockRequests([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const db = getFirestore();

      try {
        // Get user's school first
        const userPublicProfileRef = doc(db, 'users', userId, 'public', 'profile');
        const userProfileDoc = await getDoc(userPublicProfileRef);
        
        if (!userProfileDoc.exists()) {
          console.error('User profile not found');
          setFilteredCoHostInvitations([]);
          setFilteredGroupKnockRequests([]);
          setLoading(false);
          return;
        }
        
        const userProfile = userProfileDoc.data();
        if (!userProfile?.school) {
          console.error('User school not found');
          setFilteredCoHostInvitations([]);
          setFilteredGroupKnockRequests([]);
          setLoading(false);
          return;
        }

        const userSchool = userProfile.school;

        // Filter co-host invitations
        const validCoHostInvitations: CoHostInvitation[] = [];
        for (const invitation of coHostInvitations) {
          try {
            // Check if event is deleted
            const eventMainRef = doc(db, 'schools', userSchool, 'events', invitation.eventId);
            const eventMainDoc = await getDoc(eventMainRef);
            
            if (!eventMainDoc.exists()) {
              continue; // Event doesn't exist, skip invitation
            }
            
            const eventMainData = eventMainDoc.data();
            if (eventMainData?.isDeleted) {
              continue; // Event is deleted, skip invitation
            }
            
            // Event exists and is not deleted, keep invitation
            validCoHostInvitations.push(invitation);
          } catch (error) {
            console.error(`Error checking event ${invitation.eventId} for co-host invitation:`, error);
            // On error, skip the invitation to be safe
          }
        }

        // Filter group knock requests
        const validGroupKnockRequests: GroupKnockRequest[] = [];
        for (const request of groupKnockRequests) {
          try {
            // Check if event is deleted
            const eventMainRef = doc(db, 'schools', userSchool, 'events', request.eventId);
            const eventMainDoc = await getDoc(eventMainRef);
            
            if (!eventMainDoc.exists()) {
              continue; // Event doesn't exist, skip request
            }
            
            const eventMainData = eventMainDoc.data();
            if (eventMainData?.isDeleted) {
              continue; // Event is deleted, skip request
            }
            
            // Event exists and is not deleted, keep request
            validGroupKnockRequests.push(request);
          } catch (error) {
            console.error(`Error checking event ${request.eventId} for group knock request:`, error);
            // On error, skip the request to be safe
          }
        }

        setFilteredCoHostInvitations(validCoHostInvitations);
        setFilteredGroupKnockRequests(validGroupKnockRequests);
        
      } catch (error) {
        console.error('Error filtering invitations:', error);
        // On error, show no invitations to be safe
        setFilteredCoHostInvitations([]);
        setFilteredGroupKnockRequests([]);
      } finally {
        setLoading(false);
      }
    };

    filterInvitations();
  }, [coHostInvitations, groupKnockRequests, userId]);

  return {
    coHostInvitations: filteredCoHostInvitations,
    groupKnockRequests: filteredGroupKnockRequests,
    loading
  };
};
