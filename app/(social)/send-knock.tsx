import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator, Alert, TextInput } from 'react-native';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import { getAuth } from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc, onSnapshot } from '@react-native-firebase/firestore';
import { getUserFriends } from '../../services/friendService';
import { getUserProfileSafe } from '../../services/profileService';
import { UserProfile, KnockEntry, KnockMember } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import functions from '@react-native-firebase/functions';

// Utility function to handle Firebase Functions errors
const handleFirebaseError = (error: any, context: string) => {
  console.error(`Error in ${context}:`, error);
  
  let errorMessage = 'An unexpected error occurred. Please try again.';
  let errorTitle = 'Error';
  
  // Check for Firebase Functions specific error codes
  switch (error.code) {
    case 'resource-exhausted':
      errorMessage = 'Rate limit exceeded. Please wait before trying again.';
      errorTitle = 'Rate Limit';
      break;
    case 'already-exists':
      errorMessage = 'This action has already been completed.';
      errorTitle = 'Already Completed';
      break;
    case 'invalid-argument':
      errorMessage = error.message || 'Invalid request. Please try again.';
      errorTitle = 'Invalid Request';
      break;
    case 'not-found':
      errorMessage = 'The requested resource was not found.';
      errorTitle = 'Not Found';
      break;
    case 'failed-precondition':
      errorMessage = error.message || 'Cannot perform this action at this time.';
      errorTitle = 'Cannot Complete';
      break;
    case 'permission-denied':
      errorMessage = 'You do not have permission to perform this action.';
      errorTitle = 'Permission Denied';
      break;
    case 'unauthenticated':
      errorMessage = 'Please sign in again to continue.';
      errorTitle = 'Authentication Required';
      break;
    case 'unavailable':
      errorMessage = 'Service temporarily unavailable. Please try again later.';
      errorTitle = 'Service Unavailable';
      break;
    case 'deadline-exceeded':
      errorMessage = 'Request timed out. Please try again.';
      errorTitle = 'Timeout';
      break;
    case 'internal':
      errorMessage = 'An internal error occurred. Please try again later.';
      errorTitle = 'Internal Error';
      break;
    default:
      if (error.message) {
        errorMessage = error.message;
      }
      errorTitle = 'Error';
  }
  
  return { title: errorTitle, message: errorMessage };
};

export default function SendKnockScreen() {
  const params = useLocalSearchParams();
  const eventId = typeof params.eventId === 'string' ? params.eventId : '';
  const eventTitle = typeof params.eventTitle === 'string' ? params.eventTitle : '';
  const exclusivity = typeof params.exclusivity === 'string' ? params.exclusivity : '';
  
  const [friends, setFriends] = useState<{ data: UserProfile; uid: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formingKnock, setFormingKnock] = useState<KnockEntry | null>(null);
  const [hasKnocked, setHasKnocked] = useState(false);
  const [knockStatus, setKnockStatus] = useState<string | null>(null);
  const [pendingInvitations, setPendingInvitations] = useState<string[]>([]);
  const [availableMembers, setAvailableMembers] = useState<{ userId: string; username: string; profilePic?: string }[]>([]);
  
  const user = getAuth().currentUser;

  useEffect(() => {
    if (!user) return;
    
    loadFriends();
    loadKnockStatus();
    
    // Setup listener and store unsubscribe function
    const unsubscribe = setupFormingKnockListener();
    
    // Cleanup function that runs when component unmounts or dependencies change
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [user, eventId]);

  const setupFormingKnockListener = () => {
    if (!user) return;

    const db = getFirestore();
    const userPrivateDataRef = doc(db, 'users', user.uid, 'private', 'data');
    
    const unsubscribe = onSnapshot(userPrivateDataRef, async (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (!data) return;
        const existingKnockId = data.formingKnocks?.[eventId];
        
        if (existingKnockId) {
          const knockRef = doc(db, 'knocks', existingKnockId);
          const knockDoc = await getDoc(knockRef);
          if (knockDoc.exists()) {
            const knockData = knockDoc.data() as KnockEntry;
            if (knockData.status === 'forming') {
              setFormingKnock(knockData);
              
              // Get available members (those in permissions but not in members)
              const availableMembersList = [];
              for (const permissionUserId of knockData.permissions) {
                const isInMembers = knockData.members.some(member => member.userId === permissionUserId);
                if (!isInMembers) {
                  try {
                    // Use safe version that shows "Deleted Account" for display purposes
                    const profile = await getUserProfileSafe(permissionUserId);
                    if (profile) {
                      availableMembersList.push({
                        userId: permissionUserId,
                        username: profile.username,
                        profilePic: profile.profilePic,
                        isDeleted: profile.isDeleted
                      });
                    }
                  } catch (error) {
                    console.error('Error fetching profile for available member:', error);
                  }
                }
              }
              setAvailableMembers(availableMembersList);
            }
          }
        } else {
          setFormingKnock(null);
          setAvailableMembers([]);
        }
        
        // Load pending invitations
        const sentRequests = data.sentGroupKnockRequests || [];
        const pendingRequestsForEvent = sentRequests.filter((request: any) => 
          request.eventId === eventId && request.status === 'pending'
        );
        setPendingInvitations(pendingRequestsForEvent.map((request: any) => request.toUserId));
      }
    });

    return unsubscribe;
  };

  const loadKnockStatus = async () => {
    if (!user) return;
    try {
      // Check if user has already knocked on this event
      const db = getFirestore();
      const userPrivateDataRef = doc(db, 'users', user.uid, 'private', 'data');
      const docSnap = await getDoc(userPrivateDataRef);
      
      if (docSnap.exists()) {
        const data = docSnap.data();
        const knockedEventIDs = data?.knockedEventIDs || [];
        setHasKnocked(knockedEventIDs.includes(eventId));
        
        // Check for existing knock status
        if (knockedEventIDs.includes(eventId)) {
          // User has knocked, check the status
          const formingKnocks = data?.formingKnocks || {};
          const existingKnockId = formingKnocks[eventId];
          
          if (existingKnockId) {
            const knockRef = doc(db, 'knocks', existingKnockId);
            const knockDoc = await getDoc(knockRef);
            if (knockDoc.exists()) {
              const knockData = knockDoc.data() as KnockEntry;
              setKnockStatus(knockData.status);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error loading knock status:', error);
      setHasKnocked(false);
      setKnockStatus(null);
    }
  };

  const loadFriends = async () => {
    if (user) {
      setLoading(true);
      try {
        const friendsList = await getUserFriends(user.uid);
        setFriends(friendsList);
      } catch (error) {
        console.error('Error loading friends:', error);
        Alert.alert('Error', 'Failed to load friends');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleInviteFriend = async (friendId: string) => {
    if (!user?.uid) {
      Alert.alert('Error', 'User not authenticated');
      return;
    }

    setSubmitting(true);
    try {
      const sendGroupKnockInviteFunction = functions().httpsCallable('sendGroupKnockInvite');
      const result = await sendGroupKnockInviteFunction({
        eventId: eventId,
        friendId: friendId,
      });
      
      const data = result.data as { success: boolean; message?: string };
      
      if (data.success) {
        Alert.alert('Success', `Invitation sent to ${friends.find(f => f.uid === friendId)?.data.username || 'friend'}!`);
      } else {
        Alert.alert('Error', data.message || 'Failed to send invitation');
      }
    } catch (error: any) {
      const errorInfo = handleFirebaseError(error, 'sendGroupKnockInvite');
      Alert.alert(errorInfo.title, errorInfo.message);
    } finally {
      setSubmitting(false);
    }
  };

  const refreshFormingKnockData = async () => {
    if (!user || !formingKnock) return;
    
    try {
      const db = getFirestore();
      const knockRef = doc(db, 'knocks', formingKnock.knockId);
      const knockDoc = await getDoc(knockRef);
      
      if (knockDoc.exists()) {
        const knockData = knockDoc.data() as KnockEntry;
        if (knockData.eventId === eventId && knockData.status === 'forming') {
          setFormingKnock(knockData);
          
          // Update available members
          const availableMembersList = [];
          for (const permissionUserId of knockData.permissions) {
            const isInMembers = knockData.members.some(member => member.userId === permissionUserId);
            if (!isInMembers) {
              try {
                                    const profile = await getUserProfileSafe(permissionUserId);
                if (profile) {
                  availableMembersList.push({
                    userId: permissionUserId,
                    username: profile.username,
                    profilePic: profile.profilePic
                  });
                }
              } catch (error) {
                console.error('Error fetching profile for available member:', error);
              }
            }
          }
          setAvailableMembers(availableMembersList);
        }
      }
    } catch (error) {
      console.error('Error refreshing forming knock data:', error);
    }
  };

  const handleAddMember = async (memberId: string) => {
    if (!user?.uid || !formingKnock) {
      Alert.alert('Error', 'Cannot add member at this time');
      return;
    }

    setSubmitting(true);
    try {
      const addToGroupKnockFunction = functions().httpsCallable('addToGroupKnock');
      const result = await addToGroupKnockFunction({
        knockId: formingKnock.knockId,
        memberId: memberId,
      });
      
      const data = result.data as { success: boolean; message?: string };
      
      if (data.success) {
        await refreshFormingKnockData();
        Alert.alert('Success', 'Member added to group!');
      } else {
        Alert.alert('Error', data.message || 'Failed to add member');
      }
    } catch (error: any) {
      const errorInfo = handleFirebaseError(error, 'addToGroupKnock');
      Alert.alert(errorInfo.title, errorInfo.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!user?.uid || !formingKnock) {
      Alert.alert('Error', 'Cannot remove member at this time');
      return;
    }

    const member = formingKnock.members.find(m => m.userId === memberId);
    const memberName = member?.username || 'Member';

    Alert.alert(
      'Remove Member',
      `Are you sure you want to remove ${memberName} from the group?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              const removeFromGroupKnockFunction = functions().httpsCallable('removeFromGroupKnock');
              const result = await removeFromGroupKnockFunction({
                knockId: formingKnock.knockId,
                memberId: memberId,
              });
              
              const data = result.data as { success: boolean; message?: string };
              
              if (data.success) {
                await refreshFormingKnockData();
                Alert.alert('Success', `${memberName} removed from group!`);
              } else {
                Alert.alert('Error', data.message || 'Failed to remove member');
              }
            } catch (error: any) {
              const errorInfo = handleFirebaseError(error, 'removeFromGroupKnock');
              Alert.alert(errorInfo.title, errorInfo.message);
            } finally {
              setSubmitting(false);
            }
          }
        }
      ]
    );
  };

  const handleSendKnock = async () => {
    if (!user?.uid) {
      Alert.alert('Error', 'User not authenticated');
      return;
    }

    if (hasKnocked) {
      Alert.alert('Already Knocked', 'You have already knocked on this event.');
      return;
    }

    // Determine knock type and members
    const isGroupKnock = formingKnock && formingKnock.members.length > 0;
    const memberNames = isGroupKnock 
      ? formingKnock.members.map(m => m.username).join(', ')
      : 'No additional members';
    const memberCount = isGroupKnock ? formingKnock.members.length : 1;
    
    Alert.alert(
      'Send Knock',
      `Ready to send a knock with ${memberCount} member${memberCount > 1 ? 's' : ''}?\n\nIncluded: ${memberNames}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Knock',
          onPress: async () => {
            setSubmitting(true);
            try {
              const sendKnockFunction = functions().httpsCallable('sendKnock');
              const result = await sendKnockFunction({
                eventId: eventId,
              });
              
              const data = result.data as { success: boolean; message?: string };
              
              if (data.success) {
                Alert.alert('Success', 'Knock sent successfully!', [
                  { text: 'OK', onPress: () => router.back() }
                ]);
              } else {
                Alert.alert('Error', data.message || 'Failed to send knock');
              }
            } catch (error: any) {
              const errorInfo = handleFirebaseError(error, 'sendKnock');
              Alert.alert(errorInfo.title, errorInfo.message);
            } finally {
              setSubmitting(false);
            }
          }
        }
      ]
    );
  };

  const renderFriendItem = (friend: { data: UserProfile; uid: string }) => {
    const isPending = pendingInvitations.includes(friend.uid);
    const isInGroup = formingKnock?.members.some(m => m.userId === friend.uid);
    const isAvailable = availableMembers.some(m => m.userId === friend.uid);
    const isAccepted = !isPending && (isInGroup || isAvailable);

    // Don't render deleted users in actionable friend lists
    if (friend.data.isDeleted) {
      return null;
    }

    return (
      <View key={friend.uid} style={styles.friendItem}>
        <View style={styles.friendInfo}>
          <Text style={styles.friendName}>{friend.data.username}</Text>
          {isPending && <Text style={styles.statusText}>Invitation sent</Text>}
          {isAccepted && <Text style={styles.statusText}>Invitation accepted</Text>}
        </View>
        
        <View style={styles.friendActions}>
          {isPending && (
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingText}>Pending</Text>
            </View>
          )}
          {isAccepted && (
            <View style={styles.acceptedBadge}>
              <Text style={styles.acceptedText}>Accepted</Text>
            </View>
          )}
          {!isPending && !isInGroup && !isAvailable && (
            <TouchableOpacity
              style={styles.inviteButton}
              onPress={() => handleInviteFriend(friend.uid)}
              disabled={submitting}
            >
              <Text style={styles.inviteButtonText}>Invite</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderGroupMembers = () => {
    if (!formingKnock) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Group Members ({formingKnock.members.length})</Text>
        {formingKnock.members.map((member) => (
          <View key={member.userId} style={styles.memberItem}>
            <View style={styles.memberInfo}>
              <Text style={styles.memberName}>{member.username}</Text>
              {member.invitedBy && <Text style={styles.invitedByText}>Invited by you</Text>}
            </View>
            {member.userId !== user?.uid && (
              <TouchableOpacity
                style={styles.removeMemberButton}
                onPress={() => handleRemoveMember(member.userId)}
                disabled={submitting}
              >
                <FontAwesome5 name="times" size={16} color="rgba(244, 67, 54, 0.9)" />
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>
    );
  };

  const renderAvailableMembers = () => {
    if (!formingKnock || availableMembers.length === 0) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Available Members ({availableMembers.length})</Text>
        <Text style={styles.sectionSubtitle}>Add these friends back to your group</Text>
        {availableMembers.map((member) => (
          <View key={member.userId} style={styles.memberItem}>
            <View style={styles.memberInfo}>
              <Text style={styles.memberName}>{member.username}</Text>
              <Text style={styles.availableText}>Ready to add</Text>
            </View>
            <TouchableOpacity
              style={styles.addMemberButton}
              onPress={() => handleAddMember(member.userId)}
              disabled={submitting}
            >
              <FontAwesome5 name="plus" size={14} color="rgba(255, 255, 255, 0.95)" />
              <Text style={styles.addMemberButtonText}>Add</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <>
        <Stack.Screen
          options={{
            title: 'Prepare Knock',
            headerStyle: {
              backgroundColor: 'rgba(25, 25, 35, 0.95)',
            },
            headerTintColor: 'rgba(255, 107, 107, 0.9)',
            headerTitleStyle: {
              color: 'rgba(255, 255, 255, 0.95)',
              fontWeight: 'bold',
            },
          }}
        />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </>
    );
  }

  if (hasKnocked) {
    return (
      <>
        <Stack.Screen
          options={{
            title: 'Knock Sent',
            headerStyle: {
              backgroundColor: 'rgba(25, 25, 35, 0.95)',
            },
            headerTintColor: 'rgba(255, 107, 107, 0.9)',
            headerTitleStyle: {
              color: 'rgba(255, 255, 255, 0.95)',
              fontWeight: 'bold',
            },
          }}
        />
        <View style={styles.container}>
          <View style={styles.eventTitleContainer}>
            <Text style={styles.eventTitle}>{eventTitle}</Text>
          </View>
        
        <View style={styles.statusContainer}>
          <FontAwesome5 name="check-circle" size={48} color="#4CAF50" />
          <Text style={styles.statusText}>Your knock has been sent successfully!</Text>
          <Text style={styles.statusSubtext}>Check your Accepted tab for updates</Text>
        </View>
        
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Prepare Knock',
          headerStyle: {
            backgroundColor: 'rgba(25, 25, 35, 0.95)',
          },
          headerTintColor: 'rgba(255, 107, 107, 0.9)',
          headerTitleStyle: {
            color: 'rgba(255, 255, 255, 0.95)',
            fontWeight: 'bold',
          },
        }}
      />
      <View style={styles.container}>
        <View style={styles.eventTitleContainer}>
          <Text style={styles.eventTitle}>{eventTitle}</Text>
          <Text style={styles.exclusivity}>{exclusivity}</Text>
        </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {renderGroupMembers()}
        {renderAvailableMembers()}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Invite Friends</Text>
          {friends.length === 0 ? (
            <Text style={styles.emptyText}>No friends to invite</Text>
          ) : (
            friends.map(renderFriendItem)
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            styles.sendKnockButton,
            submitting && styles.sendKnockButtonDisabled
          ]}
          onPress={handleSendKnock}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.sendKnockButtonText}>
              Send Knock {formingKnock && formingKnock.members.length > 0 ? `(${formingKnock.members.length})` : ''}
            </Text>
          )}
        </TouchableOpacity>
      </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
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
    marginBottom: 4,
  },
  exclusivity: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
    fontWeight: '500',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 24,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 12,
    padding: 20,
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 4,
    elevation: 3,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.2)',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 8,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.5)',
    marginBottom: 16,
    fontStyle: 'italic',
  },
  friendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: 'rgba(35, 35, 45, 0.95)',
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: 'rgba(255, 107, 107, 0.3)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.1)',
  },
  friendInfo: {
    flex: 1,
  },

  friendName: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  statusText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  friendActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pendingBadge: {
    backgroundColor: 'rgba(255, 193, 7, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 193, 7, 0.4)',
  },
  pendingText: {
    fontSize: 12,
    color: 'rgba(255, 193, 7, 0.9)',
    fontWeight: '500',
  },
  acceptedBadge: {
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.4)',
  },
  acceptedText: {
    fontSize: 12,
    color: 'rgba(76, 175, 80, 0.9)',
    fontWeight: '500',
  },
  inviteButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
  },
  inviteButtonText: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 14,
    fontWeight: '600',
  },
  addButton: {
    backgroundColor: 'rgba(76, 175, 80, 0.9)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeButton: {
    backgroundColor: 'rgba(244, 67, 54, 0.2)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(244, 67, 54, 0.4)',
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: 'rgba(35, 35, 45, 0.95)',
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: 'rgba(255, 107, 107, 0.3)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.1)',
  },
  memberInfo: {
    flex: 1,
  },


  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  invitedByText: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
  },
  availableText: {
    fontSize: 14,
    color: 'rgba(76, 175, 80, 0.9)',
    fontWeight: '500',
  },
  addMemberButton: {
    backgroundColor: 'rgba(76, 175, 80, 0.9)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'rgba(76, 175, 80, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
  },
  addMemberButtonText: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  removeMemberButton: {
    backgroundColor: 'rgba(244, 67, 54, 0.2)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(244, 67, 54, 0.4)',
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.5)',
    fontStyle: 'italic',
    marginTop: 20,
  },
  footer: {
    padding: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(147, 112, 219, 0.2)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 1,
    shadowRadius: 4,
    elevation: 3,
  },
  sendKnockButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
  },
  sendKnockButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  sendKnockButtonText: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 18,
    fontWeight: '600',
  },
  statusContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  statusSubtext: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 8,
  },
  backButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
    paddingVertical: 16,
    margin: 20,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
  },
  backButtonText: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 18,
    fontWeight: '600',
  },
}); 