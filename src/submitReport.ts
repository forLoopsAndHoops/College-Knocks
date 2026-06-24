/**
 * Report System Cloud Function
 * Handles user reports for events and users with rate limiting
 */

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { Timestamp } from "firebase-admin/firestore";

// Initialize Firebase Admin SDK (required in the execution environment)
// Assuming admin.initializeApp() is called elsewhere or defaults are used.
const db = admin.firestore();

// Define a type for the rate limit data stored in Firestore
interface RateLimitDocument {
  [actionType: string]: admin.firestore.Timestamp[];
}

// --- Rate Limiting Helper ---
const checkRateLimitInTransaction = async (
  transaction: admin.firestore.Transaction,
  userId: string,
  actionType: string,
  rateLimitCount: number,
  rateLimitWindowMs: number
): Promise<number> => {
  const now = Timestamp.now();
  const rateLimitRef = db.collection("rateLimits").doc(userId);
  const rateLimitDoc = await transaction.get(rateLimitRef); // READ 2

  // Cast data to the defined interface for type safety
  const rateLimitData: RateLimitDocument = rateLimitDoc.exists 
    ? (rateLimitDoc.data() as RateLimitDocument) || {} 
    : {};
    
  const requestTimestamps: admin.firestore.Timestamp[] = rateLimitData[actionType] || [];
  
  // Filter out timestamps older than the rate limit window
  const recentTimestamps = requestTimestamps.filter(
    (timestamp) => now.toMillis() - timestamp.toMillis() < rateLimitWindowMs
  );

  if (recentTimestamps.length >= rateLimitCount) {
    throw new HttpsError(
      "resource-exhausted", 
      `Rate limit exceeded: Maximum ${rateLimitCount} reports per hour. Please try again later.`
    );
  }

  // Calculate remaining reports count BEFORE adding the current request
  const reportsRemaining = rateLimitCount - recentTimestamps.length - 1; 

  // Update rate limit atomically: add the current timestamp
  const newTimestamps = [...recentTimestamps, now];
  transaction.set(rateLimitRef, { [actionType]: newTimestamps }, { merge: true }); // WRITE 1 (queued)
  
  // Return the calculated remaining count, ensuring it's not negative
  return Math.max(0, reportsRemaining); 
};

// --- User Data Helper ---
async function getUserSchool(userId: string): Promise<string> {
  const userProfileRef = db.collection("users").doc(userId).collection("public").doc("profile");
  const userProfileDoc = await userProfileRef.get();
  
  if (!userProfileDoc.exists) {
    throw new HttpsError("not-found", "User profile not found");
  }
  
  const userData = userProfileDoc.data();
  if (!userData || typeof userData.school !== 'string') {
    logger.warn(`User ${userId} profile found, but 'school' field is missing or invalid.`);
    throw new HttpsError("failed-precondition", "User's affiliated school must be defined to submit a report.");
  }
  
  return userData.school;
}

// --- Validation Helper (In Transaction) ---
async function validateReportedItemInTransaction(
  transaction: admin.firestore.Transaction,
  reportedType: "event" | "user",
  reportedId: string,
  school: string
): Promise<void> {
  if (reportedType === "event") {
    // Read the event document using the transaction
    const eventRef = db.collection("schools").doc(school).collection("events").doc(reportedId);
    const eventDoc = await transaction.get(eventRef); // READ 1
    
    if (!eventDoc.exists) {
      throw new HttpsError("not-found", `Event ID ${reportedId} not found in school ${school}`);
    }
    
    const eventData = eventDoc.data();
    if (eventData?.isDeleted) {
      throw new HttpsError("not-found", "Event has been deleted");
    }
  } else if (reportedType === "user") {
    // Read the reported user's profile document using the transaction
    const userRef = db.collection("users").doc(reportedId).collection("public").doc("profile");
    const userDoc = await transaction.get(userRef); // READ 1
    
    if (!userDoc.exists) {
      throw new HttpsError("not-found", `User ID ${reportedId} profile not found`);
    }
    
    const userData = userDoc.data();
    if (userData?.isDeleted) {
      throw new HttpsError("not-found", "Reported user account has been deleted");
    }
  } else {
    // Although checked outside, this remains as a safeguard
    throw new HttpsError("invalid-argument", "Invalid reported type.");
  }
}

// Define the expected structure for the input payload
interface ReportRequestData {
  reportedType: string; // Will be validated to "event" | "user"
  reportedId: string;
  description: string;
}

// --- Main Cloud Function ---
export const submitReport = onCall(async (request) => {
  // Use the type assertion for strong typing
  const { reportedType, reportedId, description } = request.data as ReportRequestData;
  const userId = request.auth?.uid;

  // 1. Validate authentication
  if (!userId) {
    throw new HttpsError("unauthenticated", "User must be authenticated to submit reports");
  }

  // 2. Validate input types and structure (stronger check on type)
  if (!reportedType || !reportedId || !description || 
      typeof reportedType !== "string" || 
      typeof reportedId !== "string" || 
      typeof description !== "string") {
    throw new HttpsError("invalid-argument", "Missing or invalid required fields (reportedType, reportedId, description)");
  }

  // 3. Validate input content
  const trimmedDescription = description.trim();
  const validReportType = reportedType === "event" || reportedType === "user" ? reportedType : null;

  if (!validReportType) {
    throw new HttpsError("invalid-argument", "reportedType must be 'event' or 'user'");
  }
  
  if (trimmedDescription.length === 0) {
    throw new HttpsError("invalid-argument", "Description cannot be empty");
  }
  if (trimmedDescription.length > 150) {
    throw new HttpsError("invalid-argument", "Description must be 150 characters or less");
  }
  if (validReportType === "user" && reportedId === userId) {
    throw new HttpsError("invalid-argument", "Cannot report yourself");
  }

  try {
    // 4. Get user's school (Read outside transaction as dependency)
    const school = await getUserSchool(userId);

    // 5. Use transaction to ensure atomicity for validation, rate limit, and report creation
    const result = await db.runTransaction(async (transaction) => {
      
      // READ 1: Validate that the reported item exists 
      // This is the first action inside the transaction.
      await validateReportedItemInTransaction(transaction, validReportType, reportedId, school);

      // READ/WRITE 2 & 1: Check rate limit and update limit doc
      const reportsRemaining = await checkRateLimitInTransaction(
        transaction,
        userId,
        "submitReport",
        5,
        60 * 60 * 1000 // 1 hour in milliseconds
      );

      // WRITE 2: Create report document
      const reportId = db.collection("reports").doc().id;
      const reportData = {
        reportId,
        reporterId: userId,
        reportedType: validReportType,
        reportedId,
        description: trimmedDescription,
        timestamp: Timestamp.now(),
        status: "pending",
        school
      };

      const reportRef = db.collection("reports").doc(reportId);
      transaction.set(reportRef, reportData); // WRITE 2 (queued)

      return {
        success: true,
        message: "Report submitted successfully",
        reportsRemaining
      };
    });

    logger.info(`Report submitted by user ${userId} for ${validReportType} ${reportedId}`);
    return result;

  } catch (error) {
    logger.error("Error submitting report:", error);
    
    // Pass through specific HttpsErrors (like rate-limit-exceeded or not-found)
    if (error instanceof HttpsError) {
      throw error;
    }
    
    // Throw a generic error for unexpected issues
    throw new HttpsError("internal", "Failed to submit report. Please try again.");
  }
});