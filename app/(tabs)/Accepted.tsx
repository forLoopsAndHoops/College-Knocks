import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import { PublicEventInfo } from '../../types/type';
import AttendeeEventDetails from '../../components/AttendeeEventDetails';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { useUserData } from '../../context/UserDataContext';

interface AcceptedEvent {
  event: PublicEventInfo & { docId: string };
  attendeeCount: number;
  attendeeIds: string[];
  privateTime?: any;
  privateLocation?: string;
  rsvpDetails?: string;
}

const AcceptedScreen = () => {
  const [acceptedEvents, setAcceptedEvents] = useState<AcceptedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const { privateData, profile, userId } = useUserData();

  useEffect(() => {
    const fetchAcceptedEvents = async () => {
      if (!userId || !profile?.school || !privateData?.eventsAccepted) {
        setAcceptedEvents([]);
        setLoading(false);
        return;
      }

      const eventsAccepted = privateData.eventsAccepted;
if (eventsAccepted.length === 0) {
        setAcceptedEvents([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const db = getFirestore();
      const eventsData: AcceptedEvent[] = [];

      for (const eventId of eventsAccepted) {
        try {
          // First check if the event is deleted
          const eventMainRef = doc(db, 'schools', profile.school, 'events', eventId);
          const eventMainDoc = await getDoc(eventMainRef);
          
          if (!eventMainDoc.exists()) {
            continue; // Event doesn't exist, skip it
          }
          
          const eventMainData = eventMainDoc.data();
          if (eventMainData?.isDeleted) {
            continue; // Event is deleted, skip it
          }

          // Get event public info
          const eventPublicRef = doc(db, 'schools', profile.school, 'events', eventId, 'public', 'info');
          const eventPublicDoc = await getDoc(eventPublicRef);

          if (eventPublicDoc.exists()) {
            const eventData = eventPublicDoc.data();
            if (eventData) {
              const event: PublicEventInfo & { docId: string; publicLocation?: string } = {
                ...eventData,
                docId: eventId,
                publicLocation: eventData.publicLocation
              } as PublicEventInfo & { docId: string; publicLocation?: string };

              // Get host info to get attendee count and attendee IDs
              const hostInfoRef = doc(db, 'schools', profile.school, 'events', eventId, 'host', 'info');
              const hostInfoDoc = await getDoc(hostInfoRef);

              let attendeeCount = 0;
              let attendeeIds: string[] = [];
              let privateTime: any = null;
              let privateLocation: string | undefined = undefined;
              let rsvpDetails: string | undefined = undefined;

              if (hostInfoDoc.exists()) {
                const hostData = hostInfoDoc.data();
                attendeeCount = hostData?.acceptedCount || 0;

                // Get attendee IDs and private info from attending/info
                const attendingInfoRef = doc(db, 'schools', profile.school, 'events', eventId, 'attending', 'info');
                const attendingInfoDoc = await getDoc(attendingInfoRef);

                if (attendingInfoDoc.exists()) {
                  const attendingData = attendingInfoDoc.data();
                  const attendingGuests = attendingData?.attendingGuests || [];
                  attendeeIds = attendingGuests.map((guest: any) => guest.userId);
                  
                  // Get private time, location, and RSVP details for attendees
                  privateTime = attendingData?.eventTime;
                  privateLocation = attendingData?.exactLocation;
                  rsvpDetails = attendingData?.rsvpDetails;
                }
              }

              eventsData.push({
                event,
                attendeeCount,
                attendeeIds,
                privateTime,
                privateLocation,
                rsvpDetails
              });
            }
          }
        } catch (error) {
          console.error(`Error fetching event ${eventId}:`, error);
        }
      }

      // Sort events by creation date (newest first)
      eventsData.sort((a, b) => {
        const dateA = a.event.createdAt?.toDate?.() || new Date(0);
        const dateB = b.event.createdAt?.toDate?.() || new Date(0);
        return dateB.getTime() - dateA.getTime();
      });

      setAcceptedEvents(eventsData);
      setLoading(false);
    };

    fetchAcceptedEvents();
  }, [privateData?.eventsAccepted, profile?.school, userId]);

  const handleViewAttendees = (attendeeIds: string[], eventId: string) => {
    router.push({
      pathname: '/(events)/attendees',
      params: { 
        attendeeIds: JSON.stringify(attendeeIds),
        eventId: eventId
      }
    });
  };

  const renderAcceptedEvent = ({ item }: { item: AcceptedEvent }) => (
    <AttendeeEventDetails
      event={item.event}
      attendeeCount={item.attendeeCount}
      onViewAttendees={() => handleViewAttendees(item.attendeeIds, item.event.docId)}
      privateTime={item.privateTime}
      privateLocation={item.privateLocation}
      rsvpDetails={item.rsvpDetails}
    />
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Accepted Events</Text>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
          <Text style={styles.loadingText}>Loading your events...</Text>
        </View>
      ) : acceptedEvents.length === 0 ? (
        <View style={styles.emptyContainer}>
          <FontAwesome5 name="calendar-check" size={64} color="rgba(255, 255, 255, 0.3)" />
          <Text style={styles.emptyTitle}>No Accepted Events</Text>
          <Text style={styles.emptyText}>
            You haven't been accepted to any events yet.{'\n'}
            Start knocking on events to get accepted!
          </Text>
          <TouchableOpacity 
            style={styles.browseButton}
            onPress={() => router.push('/(tabs)/Home')}
          >
            <Text style={styles.browseButtonText}>Browse Events</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={acceptedEvents}
          keyExtractor={(item) => item.event.docId}
          renderItem={renderAcceptedEvent}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.5)',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  browseButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.9)',
  },
  browseButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  listContainer: {
    paddingVertical: 8,
  },
});

export default AcceptedScreen; 