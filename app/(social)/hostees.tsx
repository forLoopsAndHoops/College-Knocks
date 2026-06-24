import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import { getUserProfileSafe } from '../../services/profileService';
import { UserProfile } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

export default function HosteesScreen() {
  const params = useLocalSearchParams();
  const coHostsParam = typeof params.coHosts === 'string' ? params.coHosts : '[]';
  
  const [coHosts, setCoHosts] = useState<string[]>([]);
  const [coHostProfiles, setCoHostProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const coHostsArray = JSON.parse(coHostsParam);
      setCoHosts(coHostsArray);
      loadCoHostProfiles(coHostsArray);
    } catch (error) {
      console.error('Error parsing co-hosts:', error);
      setLoading(false);
    }
  }, [coHostsParam]);

  const loadCoHostProfiles = async (coHostIds: string[]) => {
    if (!coHostIds || coHostIds.length === 0) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const profiles: UserProfile[] = [];
      
      for (const coHostId of coHostIds) {
        try {
          // Use safe version that shows "Deleted Account" for deleted users
          const profile = await getUserProfileSafe(coHostId);
          if (profile) {
            profiles.push(profile);
          }
        } catch (error) {
          console.error(`Error loading profile for ${coHostId}:`, error);
        }
      }
      
      setCoHostProfiles(profiles);
    } catch (error) {
      console.error('Error loading co-host profiles:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCoHostPress = (coHostId: string, username: string, isDeleted: boolean) => {
    // Don't navigate to profile if user is deleted
    if (!isDeleted) {
      router.push({
        pathname: '/(profile)/view',
        params: { userId: coHostId, username }
      });
    }
  };

  if (loading) {
    return (
      <>
        <Stack.Screen
          options={{
            title: 'Co-Hosts',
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
          <Text style={styles.loadingText}>Loading co-hosts...</Text>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Co-Hosts',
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
      <ScrollView style={styles.container}>
        <View style={styles.content}>
          {coHostProfiles.length > 0 ? (
            coHostProfiles.map((profile, index) => (
              <TouchableOpacity
                key={coHosts[index]}
                style={styles.coHostItem}
                onPress={() => handleCoHostPress(coHosts[index], profile.username, profile.isDeleted || false)}
                disabled={profile.isDeleted}
              >
                <View style={styles.coHostInfo}>
                  <View style={styles.avatarContainer}>
                    {profile.isDeleted ? (
                      <FontAwesome5 name="user-slash" size={20} color="rgba(255, 255, 255, 0.5)" />
                    ) : (
                      <Text style={styles.avatarText}>
                        {profile.username.charAt(0).toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <Text style={[
                    styles.coHostName,
                    profile.isDeleted && styles.deletedUserText
                  ]}>
                    {profile.isDeleted ? 'Deleted Account' : profile.username}
                  </Text>
                </View>
                {!profile.isDeleted && (
                  <FontAwesome5 name="chevron-right" size={12} color="rgba(255, 107, 107, 0.9)" />
                )}
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.emptyState}>
              <FontAwesome5 name="users" size={48} color="rgba(255, 107, 107, 0.9)" />
              <Text style={styles.emptyStateTitle}>No co-hosts</Text>
              <Text style={styles.emptyStateText}>
                This event doesn't have any co-hosts yet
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
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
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
    marginTop: 12,
  },
  header: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.3)',
  },
  coHostsCount: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  scrollView: {
    flex: 1,
  },
  coHostItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    padding: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  coHostInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  coHostName: {
    fontSize: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
    marginLeft: 12,
  },
  avatarContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
  },
  deletedUserText: {
    color: 'rgba(255, 255, 255, 0.5)',
  },
  deletedUserSubtext: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.6)',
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
});
