// types.ts

export type EventType =
  | "Greek Life"
  | "Dorm Party"
  | "Party"
  | "Chill Sesh"
  | "On-campus Club"
  | "Fundraiser"
  | "Misc"
  | "Live Music"
  | "Food";

export interface EventOwner {
  isAnonymous: boolean;
  handle?: string;
  profilePic?: any;
}

export type ClassYear = "'26" | "'27" | "'28" | "'29";

export interface CoHostInvitation {
  eventId: string;
  eventTitle: string;
  fromUserId: string;
  fromUsername: string;
  toUserId: string; // Target user who was invited
  timestamp?: any; // Firestore timestamp - made optional
  status: 'pending' | 'accepted' | 'rejected';
}

// Unified knock participant interface
export interface KnockParticipant {
  userId: string;
  username: string;
  profilePic?: string | null;
}

// Unified knock group interface (replaces old knock structures)
export interface KnockGroup {
  groupId: string;
  participants: KnockParticipant[];
  initiatedBy: string;
  initiatedByUsername: string;
  groupNickname?: string;
  status: 'pending' | 'accepted' | 'waitlisted' | 'rejected';
  createdAt: any; // Firestore timestamp
  acceptedAt?: any; // Firestore timestamp
}

// Public user profile - readable by anyone
export interface UserProfile {
  username: string;
  createdAt: any; // Firestore timestamp
  updatedAt: any; // Firestore timestamp
  school: string;
  // Profile fields
  profilePic?: string; // File path for easy deletion
  bio?: string;
  instagram?: string;
  homeTown?: string;
  classYear?: ClassYear | null;
  photoPaths?: string[]; // File paths for easy deletion
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: any; // Firestore timestamp
  deletedBy?: string;
}

// Private user data - readable only by owner
export interface UserPrivateData {
  email: string;
  // Friend system arrays and counters
  friends?: string[];
  friendRequests?: { userId: string; username: string }[];
  sentFriendRequests?: string[];
  // Group knock request arrays and counters
  groupKnockRequests?: GroupKnockRequest[];
  sentGroupKnockRequests?: GroupKnockRequest[];
  // Co-host invitation arrays and counters
  coHostInvitations?: CoHostInvitation[];
  sentCoHostInvitations?: CoHostInvitation[];
  cohostedEvents?: { eventId: string; eventTitle: string }[]; // Array of events user is co-hosting
  // Event attendance tracking
  eventsAccepted?: string[]; // Array of event IDs the user is attending
  // Notification counters
  unviewedAcceptedEvents?: number;

  phoneNumber?: string;
  
  // Event interactions (new)
  likedEvents?: string[]; // Array of event IDs user has liked
  knockedEventIDs?: string[]; // Array of event IDs user has knocked on (for duplicate prevention)
  // Forming knocks tracking
  formingKnocks?: { [eventId: string]: string }; // Map of eventId -> knockId for efficient lookup
}

// Group knock request from one user to another
export interface GroupKnockRequest {
  invitationId: string; // ID of the invitation document
  fromUserId: string;
  fromUsername: string;
  toUserId: string; // Add this field to track who the request was sent to
  eventId: string;
  eventTitle: string;
  timestamp?: any; // Firestore timestamp - made optional
  status: 'pending' | 'accepted' | 'rejected';
}

export type ExclusivityType = 'Open Invite' | 'At the Door' | 'On the List';

// New unified knock system - Updated to match new approach
export interface KnockEntry {
  knockId: string;
  eventId: string;
  initiatedBy: string;
  initiatedByUsername: string;
  status: 'forming' | 'pending' | 'accepted' | 'rejected' | 'waitlisted';
  createdAt: any; // Firestore timestamp
  updatedAt: any; // Firestore timestamp
  sentAt?: any; // Firestore timestamp - when knock was sent
  isGroupKnock: boolean;
  groupNickname?: string;
  memberCount: number;
  members: KnockMember[];
  permissions: string[]; // User IDs that initiator can add/remove from members
  hostId: string;
  eventTitle: string;
  processedAt?: any; // Firestore timestamp
  processedBy?: string;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: any; // Firestore timestamp
  deletedBy?: string;
}

// Knock member interface (for group knocks)
export interface KnockMember {
  userId: string;
  username: string;
  profilePic?: string;
  joinedAt: any; // Firestore timestamp
  invitedBy?: string;
}

// New three-tier event structure
export interface PublicEventInfo {
  title: string;
  description: string;
  type: EventType;
  exclusivity: ExclusivityType;
  publicLocation: string; // "Sigma Chi House"
  eventTime: any; // Firestore timestamp - single event time
  createdAt: any; // Firestore timestamp
  updatedAt: any; // Firestore timestamp
  createdBy: string; // Event creator ID
  
  // Host information (fetched server-side)
  hostUsername: string;
  hostProfilePic?: string;
  
  // Optional public fields (host controlled)
  publicAcceptedCount?: number; // Only if host makes count public
  totalLikes: number; // Anonymous like count
  photo?: string; // Optional event photo URL
  coHosts: string[]; // Co-hosts array moved to public info
  coHostCount: number; // Track number of co-hosts
  
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: any; // Firestore timestamp
  deletedBy?: string;
}

export interface AttendingEventInfo {
  exactLocation: string; // "123 Greek Row"
  eventTime?: any; // Firestore timestamp - for private time storage
  rsvpDetails: string; // "Bring ID", "Dress code", etc.
  acceptedGuests: string[]; // For security rule checking
  // Note: Attending list visibility controlled by host settings
}

export interface HostEventInfo {
  // Knock management (new architecture from markdown)
  pendingKnockIds: string[];    // Only pending knock IDs (for processing)
  acceptedKnockIds: string[];   // Knock IDs (not user IDs)
  waitlistedKnockIds: string[]; // Knock IDs (not user IDs)
  rejectedKnockIds: string[];   // Knock IDs (not user IDs)
  
  // Host controls
  acceptedCount: number;          // Count of knocks (not users)
  pendingCount: number;
  rejectedCount: number;
  waitlistedCount: number;
  
  // Duplicate prevention
  knockerIDs: string[];           // All user IDs who have ever knocked (for duplicate prevention)
  
  // Visibility settings
  visibilitySettings: {
    showTimePublic: boolean;
    showLocationPublic: boolean;
    showAcceptedCountPublic: boolean;
  };
}



