import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Alert, RefreshControl } from 'react-native';
import { router, Stack } from 'expo-router';
import { getAuth } from '@react-native-firebase/auth';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import { UserProfile } from '../../types/type';
import { getUserProfileSafe } from '../../services/profileService';

export default function FriendsScreen() {
  const user = getAuth().currentUser;
  const [friends, setFriends] = useState<(UserProfile & { uid: string })[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Load friends data
  const loadFriends = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      const db = getFirestore();
      
      // Get private data from the new architecture
      const privateDataRef = doc(db, 'users', user.uid, 'private', 'data');
      const privateDataSnap = await getDoc(privateDataRef);
      
      if (privateDataSnap.exists()) {
        const privateData = privateDataSnap.data();
        const friendIds = privateData?.friends || [];
        
        if (friendIds.length > 0) {
          const friendsProfiles: (UserProfile & { uid: string })[] = [];
          
          for (const friendId of friendIds) {
            try {
              // Use safe version that shows "Deleted Account" for deleted users
              const friendProfile = await getUserProfileSafe(friendId);
              
              if (friendProfile) {
                friendsProfiles.push({
                  ...friendProfile,
                  uid: friendId
                });
              }
            } catch (error) {
              console.error(`Error fetching friend ${friendId}:`, error);
            }
          }
          
          setFriends(friendsProfiles);
        } else {
          setFriends([]);
        }
      } else {
        setFriends([]);
      }
    } catch (error) {
      console.error('Error loading friends:', error);
      Alert.alert('Error', 'Failed to load friends');
    } finally {
      setLoading(false);
    }
  };

  // Manual reload function
  const handleReload = async () => {
    setRefreshing(true);
    await loadFriends();
    setRefreshing(false);
  };

  // Load friends on mount
  useEffect(() => {
    loadFriends();
  }, [user]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading friends...</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Friends',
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
      <ScrollView 
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleReload}
            tintColor="rgba(255, 107, 107, 0.9)"
          />
        }
      >
        <View style={styles.content}>
          
          {friends.length > 0 ? (
            friends.map((friend) => (
              <TouchableOpacity 
                key={friend.uid} 
                style={styles.friendItem}
                onPress={() => {
                  // Don't navigate to profile if user is deleted
                  if (!friend.isDeleted) {
                    router.push({
                      pathname: '/(profile)/view',
                      params: { userId: friend.uid, username: friend.username }
                    });
                  }
                }}
                disabled={friend.isDeleted}
              >
                <View style={styles.friendDetails}>
                  <Text style={[
                    styles.friendUsername,
                    friend.isDeleted && styles.deletedUserText
                  ]}>
                    {friend.isDeleted ? 'Deleted Account' : `@${friend.username}`}
                  </Text>
                  {friend.isDeleted ? (
                    <Text style={styles.deletedUserSubtext}>
                      This user has deleted their account
                    </Text>
                  ) : (
                    friend.bio && (
                      <Text style={styles.friendBio} numberOfLines={2}>
                        {friend.bio}
                      </Text>
                    )
                  )}
                </View>
                <FontAwesome5 
                  name={friend.isDeleted ? "user-slash" : "chevron-right"} 
                  size={12} 
                  color={friend.isDeleted ? "rgba(255, 255, 255, 0.3)" : "rgba(255, 107, 107, 0.9)"} 
                />
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.emptyState}>
              <FontAwesome5 name="users" size={48} color="rgba(255, 107, 107, 0.9)" />
              <Text style={styles.emptyStateTitle}>No friends yet</Text>
              <Text style={styles.emptyStateText}>
                Add friends from your profile to see them here
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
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
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  section: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    marginHorizontal: 20,
    marginTop: 20,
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
  },
  reloadButton: {
    padding: 8,
  },
  reloadButtonText: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
  },
  friendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.2)',
  },
  friendDetails: {
    flex: 1,
  },
  friendUsername: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  deletedUserText: {
    color: 'rgba(255, 255, 255, 0.5)',
  },
  deletedUserSubtext: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.3)',
    marginTop: 4,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginTop: 20,
  },
  emptyStateText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  friendBio: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 4,
  },
}); 