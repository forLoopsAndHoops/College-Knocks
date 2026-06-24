import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useProfilePicURL } from '../services/useProfilePicURL';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

interface GroupMember {
  userId: string;
  username: string;
  profilePic?: string;
}

interface GroupKnockViewProps {
  members: GroupMember[];
  groupName?: string;
  eventTitle: string;
}

export default function GroupKnockView({ members, groupName, eventTitle }: GroupKnockViewProps) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>🔥 Group Knock 🔥</Text>
        <Text style={styles.eventTitle}>{eventTitle}</Text>
        {groupName && <Text style={styles.groupName}>{groupName}</Text>}
        <Text style={styles.memberCount}>{members.length} People Ready!</Text>
      </View>

      <ScrollView style={styles.membersList} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>🎉 Participants ({members.length}) 🎉</Text>
        {members.map((member, index) => (
          <MemberRow key={member.userId} member={member} index={index} />
        ))}
      </ScrollView>
    </View>
  );
}

function MemberRow({ member, index }: { member: GroupMember; index: number }) {
  const { profilePicURL, loading } = useProfilePicURL(member.profilePic);

  return (
    <View style={styles.memberRow}>
      <View style={styles.memberInfo}>
        <View style={styles.profilePicContainer}>
          {loading ? (
            <View style={styles.profilePicPlaceholder}>
              <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.8)" />
            </View>
          ) : profilePicURL ? (
            <Image source={{ uri: profilePicURL }} style={styles.profilePic} />
          ) : (
            <View style={styles.profilePicPlaceholder}>
              <FontAwesome5 name="user" size={12} color="rgba(255, 107, 107, 0.9)" />
            </View>
          )}
        </View>
        <View style={styles.memberDetails}>
          <Text style={styles.memberUsername}>@{member.username}</Text>
          <Text style={styles.memberNumber}>#{index + 1}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  header: {
    alignItems: 'center',
    paddingVertical: 30,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.6)',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 107, 107, 0.9)',
    marginBottom: 8,
  },
  eventTitle: {
    fontSize: 18,
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 4,
    textAlign: 'center',
  },
  groupName: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    marginBottom: 8,
  },
  memberCount: {
    fontSize: 16,
    color: 'rgba(255, 107, 107, 0.8)',
    fontWeight: '600',
  },
  membersList: {
    flex: 1,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginVertical: 16,
    textAlign: 'center',
  },
  memberRow: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profilePicContainer: {
    marginRight: 10,
  },
  profilePic: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  profilePicPlaceholder: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  memberDetails: {
    flex: 1,
  },
  memberUsername: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 2,
  },
  memberNumber: {
    fontSize: 12,
    color: 'rgba(255, 107, 107, 0.8)',
  },
});
