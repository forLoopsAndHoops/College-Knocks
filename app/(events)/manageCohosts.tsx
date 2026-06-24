import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator, Alert, SafeAreaView } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { getAuth } from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc, onSnapshot } from '@react-native-firebase/firestore';
import { getUserFriends } from '../../services/friendService';
import { UserProfile } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import functions from '@react-native-firebase/functions';

interface Friend {
  data: UserProfile;
  uid: string;
}

export default function ManageCohostsScreen() {
  const params = useLocalSearchParams();
  const eventId = params.eventId as string;
  const eventTitle = params.eventTitle as string;
  
  const [friends, setFriends] = useState<Friend[]>([]);
  const [currentCohosts, setCurrentCohosts] = useState<string[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userSchool, setUserSchool] = useState<string | null>(null);
  
  const user = getAuth().currentUser;
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!user || !eventId) return;
    
    const initializeData = async () => {
      try {
        const school = await loadUserSchool(); // Load school first
        loadData(); // This will now have the school
        const unsubscribe = setupUserDataListener(school); // Pass school as parameter
        if (unsubscribe) {
          unsubscribeRef.current = unsubscribe;
        }
      } catch (error) {
        console.error('Error initializing data:', error);
      }
    };
    
    initializeData();
    
    return () => {
      // Clean up the listener when component unmounts
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, [user, eventId]);

  const setupUserDataListener = (school: string) => {
    if (!user || !school) return;

    const db = getFirestore();
    const userPrivateDataRef = doc(db, 'users', user.uid, 'private', 'data');
    
    const unsubscribe = onSnapshot(userPrivateDataRef, async (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (!data) return;
        
        // Load pending invitations from real-time data (filtering out deleted events)
        const sentCoHostInvitations = data.sentCoHostInvitations || [];
        const pendingInvitationsForEvent = sentCoHostInvitations.filter((invitation: any) => 
          invitation.eventId === eventId && invitation.status === 'pending'
        );
        
        // Filter out invitations for deleted events
        const validPendingInvitations = await Promise.all(
          pendingInvitationsForEvent.map(async (invitation: any) => {
            try {
              // Check if event is deleted - use the passed school parameter
              const eventMainRef = doc(db, 'schools', school, 'events', invitation.eventId);
              const eventMainDoc = await getDoc(eventMainRef);
              
              if (!eventMainDoc.exists()) {
                return null; // Event doesn't exist
              }
              
              const eventMainData = eventMainDoc.data();
              if (eventMainData?.isDeleted) {
                return null; // Event is deleted
              }
              
              return invitation; // Event exists and is not deleted
            } catch (error) {
              console.error(`Error checking event ${invitation.eventId}:`, error);
              return null; // On error, skip the invitation
            }
          })
        );
        
        const validInvitations = validPendingInvitations.filter(inv => inv !== null);
        const pendingUserIds = validInvitations.map((invitation: any) => invitation.toUserId);
        setPendingInvitations(pendingUserIds);
      }
    });

    return unsubscribe;
  };

  const loadData = async () => {
    try {
      setLoading(true);
      
      // Load user's school
      const school = await loadUserSchool();
      
      // Load friends
      const friendsList = await getUserFriends(user!.uid);
      setFriends(friendsList);
      
      // Load current co-hosts with the school value
      await loadCurrentCohosts(school);
      
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Error', 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadUserSchool = async (): Promise<string> => {
    try {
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
      
      setUserSchool(userPublicData.school);
      return userPublicData.school;
    } catch (error) {
      console.error('Error loading user school:', error);
      throw error;
    }
  };

  const loadCurrentCohosts = async (school: string) => {
    try {
      const db = getFirestore();
      
      if (!school) {
        console.error('User school not found');
        return;
      }

      // Get event public info to get current co-hosts
      const eventPublicRef = doc(db, 'schools', school, 'events', eventId, 'public', 'info');
      const eventPublicDoc = await getDoc(eventPublicRef);
      
      if (eventPublicDoc.exists()) {
        const eventData = eventPublicDoc.data();
        const coHosts = eventData?.coHosts || [];
        setCurrentCohosts(coHosts);
      }
    } catch (error) {
      console.error('Error loading current co-hosts:', error);
    }
  };

  const handleInviteCohost = async (friendId: string) => {
    if (!user?.uid) {
      Alert.alert('Error', 'User not authenticated');
      return;
    }

    setSubmitting(true);
    try {
      const inviteCohostFunction = functions().httpsCallable('inviteCoHost');
      const result = await inviteCohostFunction({
        eventId: eventId,
        toUserId: friendId,
      });
      
      const data = result.data as { success: boolean; message?: string };
      
      if (data.success) {
        Alert.alert('Success', `Co-host invitation sent to ${friends.find(f => f.uid === friendId)?.data.username || 'friend'}!`);
        // Pending invitations will be updated automatically by the real-time listener
      } else {
        Alert.alert('Error', data.message || 'Failed to send invitation');
      }
    } catch (error: any) {
      console.error('Error inviting co-host:', error);
      Alert.alert('Error', error.message || 'Failed to send co-host invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveCohost = async (cohostId: string) => {
    Alert.alert(
      'Remove Co-Host',
      'Are you sure you want to remove this co-host?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              const removeCohostFunction = functions().httpsCallable('removeCohost');
              const result = await removeCohostFunction({
                eventId: eventId,
                cohostUserId: cohostId,
              });
              
              const data = result.data as { success: boolean; message?: string };
              
              if (data.success) {
                Alert.alert('Success', 'Co-host removed successfully!');
                // Refresh current co-hosts
                await loadCurrentCohosts(userSchool!);
              } else {
                Alert.alert('Error', data.message || 'Failed to remove co-host');
              }
            } catch (error: any) {
              console.error('Error removing co-host:', error);
              Alert.alert('Error', error.message || 'Failed to remove co-host');
            } finally {
              setSubmitting(false);
            }
          }
        }
      ]
    );
  };

  const getFriendStatus = (friendId: string) => {
    if (currentCohosts.includes(friendId)) {
      return 'current-cohost';
    } else if (pendingInvitations.includes(friendId)) {
      return 'pending';
    } else {
      return 'available';
    }
  };

  const renderCohostItem = ({ item }: { item: string }) => {
    const friend = friends.find(f => f.uid === item);
    const username = friend?.data.username || 'Unknown User';

    return (
      <View style={styles.cohostItem}>
        <View style={styles.cohostInfo}>
          <FontAwesome5 name="user" size={20} color="rgba(255, 255, 255, 0.8)" />
          <Text style={styles.cohostName}>{username}</Text>
        </View>
        <TouchableOpacity
          style={styles.removeButton}
          onPress={() => handleRemoveCohost(item)}
          disabled={submitting}
        >
          <FontAwesome5 name="times" size={16} color="#FF4444" />
        </TouchableOpacity>
      </View>
    );
  };

  const renderFriendItem = ({ item }: { item: Friend }) => {
    const status = getFriendStatus(item.uid);
    const isSubmitting = submitting;

    return (
      <View style={styles.friendItem}>
        <View style={styles.friendInfo}>
          <FontAwesome5 name="user" size={20} color="rgba(255, 255, 255, 0.8)" />
          <Text style={styles.friendName}>{item.data.username}</Text>
        </View>
        
        <View style={styles.friendActions}>
          {status === 'current-cohost' && (
            <View style={styles.currentCohostBadge}>
              <Text style={styles.currentCohostText}>Current Co-Host</Text>
            </View>
          )}
          {status === 'pending' && (
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingText}>Pending</Text>
            </View>
          )}
          {status === 'available' && (
            <TouchableOpacity
              style={[styles.inviteButton, isSubmitting && styles.disabledButton]}
              onPress={() => handleInviteCohost(item.uid)}
              disabled={isSubmitting}
            >
              <Text style={styles.inviteButtonText}>Invite</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <FontAwesome5 name="arrow-left" size={20} color="rgba(255, 107, 107, 0.9)" />
        </TouchableOpacity>
        <Text style={styles.title}>Manage Co-Hosts</Text>
      </View>

      {/* Event Title */}
      <View style={styles.eventTitleContainer}>
        <Text style={styles.eventTitle}>{eventTitle}</Text>
      </View>

      {/* Current Co-Hosts Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Current Co-Hosts ({currentCohosts.length})</Text>
        {currentCohosts.length === 0 ? (
          <Text style={styles.emptyText}>No co-hosts yet</Text>
        ) : (
          <FlatList
            data={currentCohosts}
            renderItem={renderCohostItem}
            keyExtractor={(item) => item}
            scrollEnabled={false}
          />
        )}
      </View>

      {/* Invite Friends Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Invite Friends</Text>
        {friends.length === 0 ? (
          <Text style={styles.emptyText}>No friends to invite</Text>
        ) : (
          <FlatList
            data={friends}
            renderItem={renderFriendItem}
            keyExtractor={(item) => item.uid}
            scrollEnabled={false}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  backButton: {
    marginRight: 16,
    padding: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  eventTitleContainer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 8,
  },
  eventTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    textAlign: 'center',
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.5)',
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 20,
  },
  cohostItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    padding: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  cohostInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  cohostName: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    marginLeft: 12,
    fontWeight: '500',
  },
  removeButton: {
    padding: 8,
  },
  friendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    padding: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  friendInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  friendName: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    marginLeft: 12,
    fontWeight: '500',
  },
  friendActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inviteButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  disabledButton: {
    opacity: 0.5,
  },
  inviteButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  currentCohostBadge: {
    backgroundColor: 'rgba(76, 175, 80, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  currentCohostText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  pendingBadge: {
    backgroundColor: 'rgba(255, 152, 0, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  pendingText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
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
});
