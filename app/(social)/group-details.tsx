import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Image } from 'react-native';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import { KnockGroup } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

interface GroupParticipant {
  userId: string;
  username: string;
  profilePic?: string | null;
}

const GroupDetailsScreen = () => {
  const { groupData, eventTitle, eventId } = useLocalSearchParams();
  const [loading, setLoading] = useState(false);

  // Parse the group data from params
  const group: KnockGroup = groupData ? JSON.parse(groupData as string) : null;

  useEffect(() => {
    if (!group) return;
    // No need to fetch participant profiles since they're already included in the KnockGroup
    setLoading(false);
  }, [group]);

  if (!group) {
    return (
      <>
        <Stack.Screen
          options={{
            title: 'Group Details',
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
          <View style={styles.errorContainer}>
            <FontAwesome5 name="exclamation-triangle" size={48} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.errorText}>Group data not found</Text>
          </View>
        </View>
      </>
    );
  }

  const groupDisplayName = group.groupNickname 
    ? `"${group.groupNickname}"`
    : `${group.initiatedByUsername}'s Group`;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Group Details',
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
      
      <ScrollView style={styles.content}>
        <View style={styles.eventInfo}>
          <Text style={styles.title}>{eventTitle}</Text>
          <Text style={styles.groupTitle}>{groupDisplayName}</Text>
          <Text style={styles.participantCount}>{group.participants.length} participants</Text>
          <Text style={styles.groupStatus}>Status: {group.status}</Text>
        </View>
        
        <View style={styles.divider} />
        
        <Text style={styles.sectionTitle}>Participants</Text>
        
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.loadingText}>Loading participants...</Text>
          </View>
        ) : (
          <View style={styles.participantsList}>
            {group.participants.map((participant, index) => (
              <TouchableOpacity
                key={participant.userId}
                style={styles.participantItem}
                onPress={() => router.push({ 
                  pathname: '/(profile)/view', 
                  params: { userId: participant.userId, username: participant.username } 
                })}
              >
                <View style={styles.participantInfo}>
                  <View style={styles.participantAvatar}>
                    {participant.profilePic ? (
                      <Image source={{ uri: participant.profilePic }} style={styles.avatarImage} />
                    ) : (
                      <View style={styles.avatarPlaceholder}>
                        <FontAwesome5 name="user" size={20} color="rgba(255, 107, 107, 0.9)" />
                      </View>
                    )}
                  </View>
                  <View style={styles.participantDetails}>
                    <Text style={styles.participantName}>@{participant.username}</Text>
                    {participant.userId === group.initiatedBy && (
                      <Text style={styles.groupLeader}>Knock Initiator</Text>
                    )}
                  </View>
                </View>
                <View style={styles.participantActions}>
                  <Text style={styles.participantNumber}>#{index + 1}</Text>
                  <FontAwesome5 name="chevron-right" size={12} color="rgba(255, 255, 255, 0.6)" />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  eventInfo: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  groupTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 4,
    textAlign: 'center',
    color: 'rgba(255, 107, 107, 0.9)',
  },
  participantCount: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
    marginBottom: 8,
  },
  groupStatus: {
    fontSize: 14,
    color: 'rgba(147, 112, 219, 0.8)',
    textAlign: 'center',
    textTransform: 'capitalize',
    fontWeight: '500',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(147, 112, 219, 0.6)',
    marginVertical: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
    color: 'rgba(255, 255, 255, 0.95)',
  },
  participantsList: {
    marginBottom: 20,
  },
  participantItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
  },
  participantInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  participantAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  participantDetails: {
    flex: 1,
  },
  participantName: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  groupLeader: {
    fontSize: 12,
    color: 'rgba(255, 107, 107, 0.9)',
    marginTop: 2,
    fontWeight: '500',
  },
  participantActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  participantNumber: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
    fontWeight: '600',
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
    marginTop: 12,
  },
});

export default GroupDetailsScreen; 