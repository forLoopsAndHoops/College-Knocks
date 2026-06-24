import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, ActivityIndicator, TouchableOpacity, Animated } from 'react-native';
import { useProfilePicURL } from '../services/useProfilePicURL';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { useRouter } from 'expo-router';
import KnockProfile from './KnockProfile';

interface KnockViewProps {
  knockData: any; // Raw knock data from Firestore
}

export default function KnockView({ knockData }: KnockViewProps) {
  const router = useRouter();
  const isGroupKnock = knockData.isGroupKnock || false;
  const members = knockData.members || [];

  const handleMemberPress = (userId: string) => {
    router.push(`/(profile)/view?userId=${userId}`);
  };

  if (isGroupKnock) {
    return <GroupKnockView members={members} eventTitle={knockData.eventTitle} onMemberPress={handleMemberPress} />;
  } else {
    return <SoloKnockView knockData={knockData} />;
  }
}

function SoloKnockView({ knockData }: { knockData: any }) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>👤 Solo Knock</Text>
        <Text style={styles.eventTitle}>{knockData.eventTitle}</Text>
      </View>
      
      <View style={styles.profileContainer}>
        <KnockProfile 
          userId={knockData.initiatedBy}
          username={knockData.initiatedByUsername}
          showCloseButton={false}
        />
      </View>
    </View>
  );
}

function GroupKnockView({ members, eventTitle, onMemberPress }: { members: any[]; eventTitle: string; onMemberPress: (userId: string) => void }) {
  return (
    <View style={styles.groupKnockContainer}>
      <View style={styles.groupHeader}>
        <View style={styles.groupTitleContainer}>
          <Text style={styles.groupTitle}>🔥 GROUP KNOCK 🔥</Text>
        </View>
        <View style={styles.eventInfoContainer}>
          <Text style={styles.eventTitle}>{eventTitle}</Text>
          <View style={styles.memberCountBadge}>
            <Text style={styles.memberCountText}>👥 {members.length} PEOPLE</Text>
          </View>
        </View>
      </View>

      <ScrollView style={styles.membersList} showsVerticalScrollIndicator={false}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>🎉 Participants ({members.length}) 🎉</Text>
        </View>
        {members.map((member, index) => (
          <MemberRow key={member.userId} member={member} index={index} onPress={() => onMemberPress(member.userId)} />
        ))}
      </ScrollView>
    </View>
  );
}

function MemberRow({ member, index, onPress }: { member: any; index: number; onPress: () => void }) {
  const { profilePicURL, loading } = useProfilePicURL(member.profilePic);

  return (
    <TouchableOpacity style={styles.sexyMemberRow} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.memberInfo}>
        <View style={styles.sexyProfilePicContainer}>
          {loading ? (
            <View style={styles.sexyProfilePicPlaceholder}>
              <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.9)" />
            </View>
          ) : profilePicURL ? (
            <Image source={{ uri: profilePicURL }} style={styles.sexyProfilePic} />
          ) : (
            <View style={styles.sexyProfilePicPlaceholder}>
              <FontAwesome5 name="user" size={14} color="rgba(255, 107, 107, 0.9)" />
            </View>
          )}
        </View>
        <View style={styles.memberDetails}>
          <Text style={styles.sexyMemberUsername}>@{member.username}</Text>
          <Text style={styles.sexyMemberNumber}>#{index + 1}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  header: {
    alignItems: 'center',
    paddingVertical: 20,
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
  memberCount: {
    fontSize: 16,
    color: 'rgba(255, 107, 107, 0.8)',
    fontWeight: '600',
  },
  profileContainer: {
    flex: 1,
    paddingHorizontal: 20,
  },
  profilePicContainer: {
    marginBottom: 20,
  },
  profilePic: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  profilePicPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  userInfo: {
    alignItems: 'center',
  },
  username: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 8,
  },
  userId: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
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
  // New sexy group knock styles
  groupKnockContainer: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    borderRadius: 16,
    overflow: 'hidden',
  },
  groupHeader: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    paddingVertical: 24,
    paddingHorizontal: 20,
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(255, 107, 107, 0.6)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 6,
  },
  groupTitleContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  groupTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: 'rgba(255, 107, 107, 0.95)',
    textShadowColor: 'rgba(255, 107, 107, 0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
    marginBottom: 8,
  },
  groupSubtitle: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    fontWeight: '600',
    fontStyle: 'italic',
  },
  eventInfoContainer: {
    alignItems: 'center',
  },
  memberCountBadge: {
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.6)',
    marginTop: 12,
  },
  memberCountText: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
    fontWeight: 'bold',
  },
  sectionHeader: {
    alignItems: 'center',
    marginBottom: 20,
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 8,
    textShadowColor: 'rgba(255, 107, 107, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
    fontStyle: 'italic',
  },
  sexyMemberRow: {
    backgroundColor: 'rgba(30, 30, 45, 0.95)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.3)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 4,
  },
  sexyProfilePicContainer: {
    marginRight: 12,
  },
  sexyProfilePic: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  sexyProfilePicPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  sexyMemberUsername: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  sexyMemberNumber: {
    fontSize: 12,
    color: 'rgba(255, 107, 107, 0.8)',
    fontWeight: '500',
  },
  memberStatusBadge: {
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
    borderRadius: 15,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.4)',
  },
  memberStatusText: {
    fontSize: 16,
  },

});
