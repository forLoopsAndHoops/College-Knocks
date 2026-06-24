import { useState, useEffect } from 'react';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import { useUserData } from '../context/UserDataContext';

export interface AcceptedEvent {
  eventId: string;
  eventTitle: string;
  eventData?: any;
}

export const useAcceptedEvents = () => {
  const [acceptedEvents, setAcceptedEvents] = useState<AcceptedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const { privateData, userId } = useUserData();

  // Get accepted event IDs from context
  const acceptedEventIds = privateData?.eventsAccepted || [];

  // Fetch full event data for accepted event IDs
  useEffect(() => {
    const fetchAcceptedEvents = async () => {
      if (!acceptedEventIds.length) {
        setAcceptedEvents([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const db = getFirestore();
      const events: AcceptedEvent[] = [];

      for (const eventId of acceptedEventIds) {
        try {
          if (!userId) continue;

          // Get user's school first
          const userPublicProfileRef = doc(db, 'users', userId, 'public', 'profile');
          const userProfileDoc = await getDoc(userPublicProfileRef);
          
          if (!userProfileDoc.exists()) {
            console.error('User profile not found');
            continue;
          }
          
          const userProfile = userProfileDoc.data();
          if (!userProfile?.school) {
            console.error('User school not found');
            continue;
          }

          // Get event main document first to check if it's deleted
          const eventMainRef = doc(db, 'schools', userProfile.school, 'events', eventId);
          const eventMainDoc = await getDoc(eventMainRef);
          
          if (!eventMainDoc.exists()) {
            continue; // Event doesn't exist
          }
          
          const eventMainData = eventMainDoc.data();
          if (eventMainData?.isDeleted) {
            continue; // Event is deleted, skip it
          }
          
          // Get event public info
          const eventPublicInfoRef = doc(db, 'schools', userProfile.school, 'events', eventId, 'public', 'info');
          const eventDoc = await getDoc(eventPublicInfoRef);
          
          if (eventDoc.exists()) {
            const eventData = eventDoc.data();
            events.push({
              eventId: eventId,
              eventTitle: eventData.title || 'Unknown Event',
              eventData: eventData
            });
          }
        } catch (error) {
          console.error(`Error fetching event ${eventId}:`, error);
        }
      }

      setAcceptedEvents(events);
      setLoading(false);
    };

    fetchAcceptedEvents();
  }, [acceptedEventIds]);

  return { acceptedEvents, loading };
};
