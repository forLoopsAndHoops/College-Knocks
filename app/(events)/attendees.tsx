import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

interface Attendee {
  userId: string;
  username: string;
}

const AttendeesScreen = () => {
  const params = useLocalSearchParams();
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventTitle, setEventTitle] = useState('Event');
  
  const eventId = params.eventId as string;

  useEffect(() => {
    const fetchAttendees = async () => {
      try {
        setLoading(true);
        const db = getFirestore();
        
        // Get user's school first
        const user = getAuth().currentUser;
        if (!user) {
          setLoading(false);
          return;
        }
        
        const userProfileRef = doc(db, 'users', user.uid, 'public', 'profile');
        const userProfileDoc = await getDoc(userProfileRef);
        
        if (!userProfileDoc.exists()) {
          setLoading(false);
          return;
        }
        
        const userData = userProfileDoc.data();
        const userSchool = userData?.school;
        
        if (!userSchool) {
          setLoading(false);
          return;
        }
        
        // Fetch event title from new architecture (checking if event is deleted)
        if (eventId) {
          try {
            // Check if event is deleted first
            const eventMainDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId));
            if (!eventMainDoc.exists()) {
              setEventTitle('Event Not Found');
              return;
            }
            
            const eventMainData = eventMainDoc.data();
            if (eventMainData?.isDeleted) {
              setEventTitle('Event Deleted');
              return;
            }
            
            const eventDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
            if (eventDoc.exists()) {
              const eventData = eventDoc.data();
              setEventTitle(eventData.title || 'Event');
            }
          } catch (error) {
            console.error('Error fetching event title:', error);
          }
        }

        // Get attendees from the event's attending/info document
        const attendingInfoRef = doc(db, 'schools', userSchool, 'events', eventId, 'attending', 'info');
        const attendingInfoDoc = await getDoc(attendingInfoRef);
        
        if (!attendingInfoDoc.exists()) {
          setAttendees([]);
          return;
        }
        
        const attendingData = attendingInfoDoc.data();
        const acceptedGuests = attendingData?.acceptedGuests || [];
        
        // Debug: Log what we found
        console.log('🔍 Attending data:', attendingData);
        console.log('👥 Accepted guests:', acceptedGuests);
        console.log('📊 Guests count:', acceptedGuests.length);
        
        // Create simple attendee list (like co-hosts)
        const attendeeList: Attendee[] = acceptedGuests
          .filter((guest: any) => guest && guest.userId && guest.username) // Filter out invalid guests
          .map((guest: any) => ({
            userId: guest.userId,
            username: guest.username // Use the actual username from the data
          }));
        
        setAttendees(attendeeList);
        
      } catch (error) {
        console.error('Error fetching attendees:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAttendees();
  }, [eventId]);

  const handleAttendeePress = (userId: string) => {
    router.push(`/(profile)/view?userId=${userId}`);
  };

  const renderAttendee = ({ item }: { item: Attendee }) => (
    <TouchableOpacity 
      style={styles.attendeeItem}
      onPress={() => handleAttendeePress(item.userId)}
      activeOpacity={0.7}
    >
      <View style={styles.attendeeAvatar}>
        <Text style={styles.attendeeInitial}>
          {item.username.charAt(0).toUpperCase()}
        </Text>
      </View>
      <Text style={styles.attendeeUsername}>
        {item.username}
      </Text>
      <FontAwesome5 name="chevron-right" size={16} color="rgba(255, 255, 255, 0.5)" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <FontAwesome5 name="arrow-left" size={20} color="rgba(255, 107, 107, 0.9)" />
        </TouchableOpacity>
        <Text style={styles.title}>Attendees</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.eventInfo}>
        <Text style={styles.eventTitle}>{eventTitle}</Text>
        <Text style={styles.attendeeCount}>{attendees.length} attending</Text>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
          <Text style={styles.loadingText}>Loading attendees...</Text>
        </View>
      ) : attendees.length === 0 ? (
        <View style={styles.emptyContainer}>
          <FontAwesome5 name="users" size={48} color="rgba(255, 255, 255, 0.3)" />
          <Text style={styles.emptyText}>No attendees yet</Text>
        </View>
      ) : (
        <FlatList
          data={attendees}
          keyExtractor={(item) => item.userId}
          renderItem={renderAttendee}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  backButton: {
    padding: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  placeholder: {
    width: 36,
  },
  eventInfo: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 12,
  },
  eventTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  attendeeCount: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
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
  },
  emptyText: {
    marginTop: 16,
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  listContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  attendeeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 12,
    marginBottom: 8,
    justifyContent: 'space-between',
  },
  attendeeAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  attendeeInitial: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
  },
  attendeeUsername: {
    fontSize: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
    flex: 1,
    marginLeft: 12,
  },
});

export default AttendeesScreen;
