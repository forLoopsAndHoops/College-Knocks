import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import auth from '@react-native-firebase/auth';
import { getFirestore, collection, doc, query, where, getDoc, getDocs, orderBy, limit } from '@react-native-firebase/firestore';
import { PublicEventInfo } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import functions from '@react-native-firebase/functions';
import { serializeEventData } from '../../services/utilityService';

interface KnockData {
  knockId: string;
  initiatedBy: string;
  initiatedByUsername: string;
  isGroupKnock: boolean;
  groupNickname?: string;
  members: any[];
  status: string;
}

interface EventWithKnocks extends PublicEventInfo {
  docId: string;
  pendingKnocks: KnockData[];
  acceptedKnocks: KnockData[];
  waitlistedKnocks: KnockData[];
  rejectedKnocks: KnockData[];
  pendingCount: number;
  acceptedCount: number;
  waitlistedCount: number;
  rejectedCount: number;
  knockDataLoaded?: boolean;
}

const MyEventsScreen = () => {
  const [events, setEvents] = useState<EventWithKnocks[]>([]);
  const [loading, setLoading] = useState(true);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [loadingKnockData, setLoadingKnockData] = useState<string | null>(null);
  const user = auth().currentUser;

  // Helper function to get user's school
  const getUserSchool = async (): Promise<string> => {
    const db = getFirestore();
    const userPublicProfileRef = doc(db, 'users', user!.uid, 'public', 'profile');
    const userPublicProfileDoc = await getDoc(userPublicProfileRef);
    
    if (!userPublicProfileDoc.exists()) {
      throw new Error('User public profile not found');
    }
    
    const userPublicData = userPublicProfileDoc.data();
    if (!userPublicData?.school) {
      throw new Error('User school not found');
    }
    
    return userPublicData.school;
  };

  // Fetch knock data for a given knock ID (excluding deleted knocks)
  const fetchKnockData = async (knockId: string): Promise<KnockData | null> => {
    try {
      const db = getFirestore();
      const knockDoc = await getDoc(doc(db, 'knocks', knockId));
      if (knockDoc.exists()) {
        const data = knockDoc.data();
        
        // Check if knock is deleted
        if (data.isDeleted) {
          return null; // Skip deleted knocks
        }
        
        return {
          knockId: knockId,
          initiatedBy: data.initiatedBy,
          initiatedByUsername: data.initiatedByUsername,
          isGroupKnock: data.isGroupKnock || false,
          groupNickname: data.groupNickname,
          members: data.members || [],
          status: data.status
        };
      }
    } catch (error) {
      console.error('Error fetching knock data:', error);
    }
    return null;
  };

  // Load knock data for a specific event (lazy loading)
  const loadKnockDataForEvent = async (eventId: string) => {
    if (loadingKnockData === eventId) return; // Prevent duplicate requests
    
    setLoadingKnockData(eventId);
    
    try {
      const db = getFirestore();
      const userSchool = await getUserSchool();
      const hostInfoRef = doc(db, 'schools', userSchool, 'events', eventId, 'host', 'info');
      const hostInfoDoc = await getDoc(hostInfoRef);
      
      let pendingKnocks: KnockData[] = [];
      let acceptedKnocks: KnockData[] = [];
      let waitlistedKnocks: KnockData[] = [];
      let rejectedKnocks: KnockData[] = [];
      let pendingCount = 0;
      let acceptedCount = 0;
      let waitlistedCount = 0;
      let rejectedCount = 0;

      if (hostInfoDoc.exists()) {
        const hostData = hostInfoDoc.data();
        
        // Get counts
        pendingCount = hostData.pendingCount || 0;
        acceptedCount = hostData.acceptedCount || 0;
        waitlistedCount = hostData.waitlistedCount || 0;
        rejectedCount = hostData.rejectedCount || 0;

        // Fetch knock data for each category
        const pendingKnockIds = hostData.pendingKnockIds || [];
        const acceptedKnockIds = hostData.acceptedKnockIds || [];
        const waitlistedKnockIds = hostData.waitlistedKnockIds || [];
        const rejectedKnockIds = hostData.rejectedKnockIds || [];

        // Fetch all knock data in parallel
        const [pendingData, acceptedData, waitlistedData, rejectedData] = await Promise.all([
          Promise.all(pendingKnockIds.map(id => fetchKnockData(id))),
          Promise.all(acceptedKnockIds.map(id => fetchKnockData(id))),
          Promise.all(waitlistedKnockIds.map(id => fetchKnockData(id))),
          Promise.all(rejectedKnockIds.map(id => fetchKnockData(id)))
        ]);

        pendingKnocks = pendingData.filter(knock => knock !== null) as KnockData[];
        acceptedKnocks = acceptedData.filter(knock => knock !== null) as KnockData[];
        waitlistedKnocks = waitlistedData.filter(knock => knock !== null) as KnockData[];
        rejectedKnocks = rejectedData.filter(knock => knock !== null) as KnockData[];
      }

      // Update the specific event with knock data
      setEvents(prevEvents => 
        prevEvents.map(event => 
          event.docId === eventId 
            ? {
                ...event,
                pendingKnocks,
                acceptedKnocks,
                waitlistedKnocks,
                rejectedKnocks,
                pendingCount,
                acceptedCount,
                waitlistedCount,
                rejectedCount,
                knockDataLoaded: true
              }
            : event
        )
      );
      
    } catch (error) {
      console.error(`Error loading knock data for event ${eventId}:`, error);
    } finally {
      setLoadingKnockData(null);
    }
  };

  useEffect(() => {
    if (!user) return;
    
    const loadMyEvents = async () => {
      try {
        setLoading(true);
        const db = getFirestore();
        const userSchool = await getUserSchool();
        
        // Single efficient query: Get all non-deleted events created by the user
        const eventsCollection = collection(db, 'schools', userSchool, 'events');
        const myEventsQuery = query(
          eventsCollection,
          where('createdBy', '==', user.uid),
          where('isDeleted', '==', false),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        
        console.log('🚀 Loading my events with single query...');
        const myEventsSnapshot = await getDocs(myEventsQuery);
        console.log(`✅ Found ${myEventsSnapshot.docs.length} events created by user`);
        
        // Process all events efficiently
        const myEvents: EventWithKnocks[] = myEventsSnapshot.docs.map(eventDoc => {
          const eventData = eventDoc.data();
          return {
            ...eventData,
            docId: eventDoc.id,
            pendingKnocks: [],
            acceptedKnocks: [],
            waitlistedKnocks: [],
            rejectedKnocks: [],
            pendingCount: 0,
            acceptedCount: 0,
            waitlistedCount: 0,
            rejectedCount: 0,
            knockDataLoaded: false
          } as EventWithKnocks;
        });
        
        setEvents(myEvents);
        
      } catch (error) {
        console.error('Error loading my events:', error);
        Alert.alert('Error', 'Failed to load your events. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    loadMyEvents();
  }, [user]);

  const toggleDropdown = async (docId: string) => {
    if (openDropdown === docId) {
      // Close dropdown
      setOpenDropdown(null);
    } else {
      // Open dropdown and load knock data if not already loaded
      setOpenDropdown(docId);
      
      const event = events.find(e => e.docId === docId);
      if (event && !event.knockDataLoaded) {
        await loadKnockDataForEvent(docId);
      }
    }
  };

  // Handle knock actions
  const handleKnockAction = async (knockId: string, action: 'accept' | 'waitlist' | 'reject', eventId: string) => {
    setProcessingAction(`${knockId}-${action}`);
    
    try {
      let functionName: string;
      switch (action) {
        case 'accept':
          functionName = 'acceptKnock';
          break;
        case 'waitlist':
          functionName = 'waitlistKnock';
          break;
        case 'reject':
          functionName = 'rejectKnock';
          break;
        default:
          throw new Error('Invalid action');
      }
      
      const knockFunction = functions().httpsCallable(functionName);
      await knockFunction({ knockId });
      
      Alert.alert('Success', `Knock ${action}ed successfully!`);
      
      // Refresh the knock data for this specific event
      await loadKnockDataForEvent(eventId);
      
    } catch (error) {
      console.error(`Error ${action}ing knock:`, error);
      Alert.alert('Error', `Failed to ${action} knock. Please try again.`);
    } finally {
      setProcessingAction(null);
    }
  };

  // Handle event deletion
  const handleDeleteEvent = async (eventId: string, eventTitle: string) => {
    Alert.alert(
      'Delete Event',
      `Are you sure you want to delete "${eventTitle}"? This action cannot be undone.`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setProcessingAction(`delete-${eventId}`);
            
            try {
              // Get user's school first
              const db = getFirestore();
              const userPublicProfileRef = doc(db, 'users', user!.uid, 'public', 'profile');
              const userPublicProfileDoc = await getDoc(userPublicProfileRef);
              
              if (!userPublicProfileDoc.exists()) {
                throw new Error('User profile not found');
              }
              
              const userPublicData = userPublicProfileDoc.data();
              if (!userPublicData?.school) {
                throw new Error('User school not found');
              }
              
              const deleteEventFunction = functions().httpsCallable('deleteEvent');
              await deleteEventFunction({ eventId, school: userPublicData.school });
              
              Alert.alert('Success', 'Event deleted successfully!');
              
              // Remove the deleted event from the local state
              setEvents(prevEvents => prevEvents.filter(event => event.docId !== eventId));
              
            } catch (error) {
              console.error('Error deleting event:', error);
              Alert.alert('Error', 'Failed to delete event. Please try again.');
            } finally {
              setProcessingAction(null);
            }
          },
        },
      ]
    );
  };

  // Render a single knock item
  const renderKnockItem = (knock: KnockData, eventId: string) => {
    const isProcessing = processingAction === `${knock.knockId}-accept` || 
                        processingAction === `${knock.knockId}-waitlist` || 
                        processingAction === `${knock.knockId}-reject`;

    // Determine display text
    let displayText: string;
    if (knock.isGroupKnock) {
      displayText = knock.groupNickname 
        ? `"${knock.groupNickname}"`
        : `Group knock by @${knock.initiatedByUsername}`;
    } else {
      displayText = `@${knock.initiatedByUsername}`;
    }

    // Get status color for visual indication
    const getStatusColor = (status: string) => {
      switch (status) {
        case 'pending': return 'rgba(255, 152, 0, 0.8)'; // Orange
        case 'accepted': return 'rgba(76, 175, 80, 0.8)'; // Green
        case 'waitlisted': return 'rgba(33, 150, 243, 0.8)'; // Blue
        case 'rejected': return 'rgba(244, 67, 54, 0.8)'; // Red
        default: return 'rgba(255, 255, 255, 0.6)';
      }
    };

    return (
      <TouchableOpacity 
        key={knock.knockId} 
        style={[styles.knockItem, { borderLeftColor: getStatusColor(knock.status), borderLeftWidth: 4 }]}
        onPress={() => {
          if (knock.isGroupKnock) {
            // Navigate to group details for group knocks
            const groupData = {
              groupNickname: knock.groupNickname,
              initiatedBy: knock.initiatedBy,
              initiatedByUsername: knock.initiatedByUsername,
              participants: knock.members,
              status: knock.status
            };
            
            router.push({
              pathname: '/(social)/group-details',
              params: { 
                groupData: JSON.stringify(groupData),
                eventTitle: events.find(e => e.docId === eventId)?.title || 'Event',
                eventId: eventId
              }
            });
          } else {
            // Navigate to individual profile for solo knocks
            router.push({
              pathname: '/(profile)/view',
              params: { 
                userId: knock.initiatedBy,
                username: knock.initiatedByUsername
              }
            });
          }
        }}
      >
        <View style={styles.knockContent}>
          <Text style={styles.knockText}>{displayText}</Text>
          <View style={styles.knockInfo}>
            {knock.isGroupKnock && (
              <Text style={styles.memberCount}>{knock.members.length} members</Text>
            )}
            <View style={[styles.statusIndicator, { backgroundColor: getStatusColor(knock.status) }]}>
              <Text style={styles.statusText}>{knock.status.charAt(0).toUpperCase() + knock.status.slice(1)}</Text>
            </View>
          </View>
        </View>
        
        {/* Show action buttons based on knock status */}
        {knock.status === 'pending' && (
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={[styles.actionButton, styles.acceptButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'accept', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Accept</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.waitlistButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'waitlist', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Waitlist</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.rejectButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'reject', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}
        
        {knock.status === 'accepted' && (
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={[styles.actionButton, styles.rejectButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'reject', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}
        
        {knock.status === 'waitlisted' && (
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={[styles.actionButton, styles.acceptButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'accept', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Accept</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.rejectButton, isProcessing && { opacity: 0.5 }]}
              onPress={() => handleKnockAction(knock.knockId, 'reject', eventId)}
              disabled={isProcessing}
            >
              <Text style={styles.actionButtonText}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Rejected knocks have no action buttons */}
        
        {isProcessing && <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.9)" style={styles.processingIndicator} />}
      </TouchableOpacity>
    );
  };

  // Render a section of knocks
  const renderKnockSection = (title: string, knocks: KnockData[], eventId: string) => {
    return (
      <View style={styles.dropdownSection}>
        <Text style={styles.dropdownSectionTitle}>{title}</Text>
        {knocks.length > 0 ? (
          knocks.map((knock) => renderKnockItem(knock, eventId))
        ) : (
          <Text style={styles.emptySectionText}>No {title.toLowerCase()} knocks</Text>
        )}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen 
        options={{ 
          headerShown: false 
        }} 
      />
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <FontAwesome5 name="arrow-left" size={20} color="rgba(255, 107, 107, 0.9)" />
        </TouchableOpacity>
        <Text style={styles.title}>My Events</Text>
        <View style={styles.placeholder} />
      </View>
      
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
        ) : events.length === 0 ? (
          <Text style={styles.emptyText}>You haven't posted any events yet.</Text>
        ) : (
          <FlatList
            data={events}
            keyExtractor={item => item.docId}
            renderItem={({ item }) => (
            <View style={styles.eventItem}>
              <View style={styles.eventHeader}>
                <TouchableOpacity onPress={() => toggleDropdown(item.docId)} style={styles.eventTitleContainer}>
                  <Text style={styles.eventTitle}>{item.title}</Text>
                </TouchableOpacity>
                <View style={styles.eventButtons}>
                  <TouchableOpacity 
                    style={styles.manageCohostsButton}
                    onPress={() => router.push({
                      pathname: '/(events)/manageCohosts',
                      params: { 
                        eventId: item.docId,
                        eventTitle: item.title
                      }
                    })}
                  >
                    <Text style={styles.manageCohostsButtonText}>Co-Hosts</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    style={styles.viewEventButton}
                    onPress={() => router.push({
                      pathname: '/(events)/[id]',
                      params: { 
                        id: item.docId
                      }
                    })}
                  >
                    <Text style={styles.viewEventButtonText}>View Event</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    style={[styles.deleteButton, processingAction === `delete-${item.docId}` && { opacity: 0.5 }]}
                    onPress={() => handleDeleteEvent(item.docId, item.title)}
                    disabled={processingAction === `delete-${item.docId}`}
                  >
                    <Text style={styles.deleteButtonText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
              
              {openDropdown === item.docId && (
                <View style={styles.dropdownMenu}>
                  {loadingKnockData === item.docId ? (
                    <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.9)" />
                  ) : (
                    <View style={styles.dropdownContent}>
                      {renderKnockSection(`Pending (${item.pendingCount})`, item.pendingKnocks, item.docId)}
                      <View style={styles.dropdownDivider} />
                      {renderKnockSection(`Accepted (${item.acceptedCount})`, item.acceptedKnocks, item.docId)}
                      <View style={styles.dropdownDivider} />
                      {renderKnockSection(`Waitlist (${item.waitlistedCount})`, item.waitlistedKnocks, item.docId)}
                      <View style={styles.dropdownDivider} />
                      {renderKnockSection(`Rejected (${item.rejectedCount})`, item.rejectedKnocks, item.docId)}
                    </View>
                  )}
                </View>
              )}
            </View>
          )}
        />
        )}
      </View>
      </SafeAreaView>
    </>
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
  content: {
    flex: 1,
    padding: 20,
  },
  eventItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.2)',
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 8,
    marginBottom: 8,
  },
  eventHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  eventButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventTitleContainer: {
    flex: 1,
  },
  eventTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  manageCohostsButton: {
    backgroundColor: 'rgba(255, 152, 0, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 152, 0, 0.9)',
  },
  manageCohostsButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  viewEventButton: {
    backgroundColor: 'rgba(147, 112, 219, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.9)',
  },
  viewEventButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  deleteButton: {
    backgroundColor: 'rgba(244, 67, 54, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(244, 67, 54, 0.9)',
  },
  deleteButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  emptyText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    marginTop: 40,
  },
  dropdownMenu: {
    marginTop: 12,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 8,
    padding: 12,
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  dropdownContent: {
    gap: 8,
  },
  dropdownSection: {
    marginBottom: 8,
  },
  dropdownSectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 8,
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: 'rgba(147, 112, 219, 0.3)',
    marginVertical: 8,
  },
  knockItem: {
    backgroundColor: 'rgba(30, 20, 45, 0.8)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.3)',
  },
  knockContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  knockInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  knockText: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
    flex: 1,
  },
  memberCount: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.6)',
  },
  statusIndicator: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    color: 'white',
    fontWeight: 'bold',
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 4,
    alignItems: 'center',
  },
  acceptButton: {
    backgroundColor: 'rgba(76, 175, 80, 0.8)',
  },
  waitlistButton: {
    backgroundColor: 'rgba(255, 152, 0, 0.8)',
  },
  rejectButton: {
    backgroundColor: 'rgba(244, 67, 54, 0.8)',
  },
  actionButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  processingIndicator: {
    position: 'absolute',
    right: 8,
    top: 8,
  },
  emptySectionText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.5)',
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 8,
  },
});

export default MyEventsScreen;
