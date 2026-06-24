/**
 * Main index file for Firebase Cloud Functions
 * Exports all cloud functions from their respective modules
 */

import * as admin from "firebase-admin";

// Initialize Firebase Admin SDK
admin.initializeApp();

// Export user functions
export {
  createUserProfile,
  updateUserProfile,
} from "./userFunctions";

// Export file functions
export {
  uploadProfilePicture,
  uploadThreeUserPhotos,
  deleteAllUserPhotos,
  scheduledCleanupTempPhotos,
} from "./fileFunctions";

// Export friend functions
export {
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
} from "./friendFunctions";

// Export event functions
export {
  createEvent,
} from "./eventFunctions";

// Export knock functions
export {
  sendGroupKnockInvite,
  acceptKnockInvitation,
  rejectGroupKnockRequest,
  addToGroupKnock,
  removeFromGroupKnock,
} from "./knockFunctions";

// Export send knock function
export {
  sendKnock,
} from "./sendKnock";

// Export host management functions
export {
  acceptKnock,
  rejectKnock,
  waitlistKnock,
} from "./hostManagement";

// Export co-host functions
export {
  inviteCoHost,
  acceptCoHostInvite,
  rejectCoHostInvite,
  removeCohost,
} from "./coHostFunctions";

// Export delete functions
export {
  deleteEvent,
} from "./deleteEventFunction";

// Export user deletion functions
export {
  deleteUserProfile,
} from "./deleteUserFunction";

// Export like functions
export {
  likeEvent,
  unlikeEvent,
} from "./handleLikeFunctions";

// Export report functions
export {
  submitReport,
} from "./submitReport";
