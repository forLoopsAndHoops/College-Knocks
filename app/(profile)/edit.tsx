import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { router, Stack } from 'expo-router';
import { getAuth } from '@react-native-firebase/auth';
import { getFunctions, httpsCallable } from '@react-native-firebase/functions';
import { getUserProfile } from '../../services/profileService';
import { ClassYear } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

// Character limits - MUST MATCH SERVER-SIDE VALIDATION
const CHARACTER_LIMITS = {
  username: 20, // Server validates 3-20 characters
  bio: 160,     // Server validates max 160 characters
  instagram: 30, // Server validates max 30 characters
  homeTown: 50,  // Server validates max 50 characters
};

export default function EditProfileScreen() {
  const user = getAuth().currentUser;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // Form fields - these are the current form values (what user is editing)
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [instagram, setInstagram] = useState('');
  const [homeTown, setHomeTown] = useState('');
  const [classYear, setClassYear] = useState<ClassYear | ''>('');
  
  // Original profile data - this is the last known good state from the server
  const [originalProfile, setOriginalProfile] = useState<any>(null);

  const classYearOptions: { value: ClassYear; label: string }[] = [
    { value: "'26", label: "Class of '26" },
    { value: "'27", label: "Class of '27" },
    { value: "'28", label: "Class of '28" },
    { value: "'29", label: "Class of '29" },
  ];

  useEffect(() => {
    if (user) {
      loadProfile();
    }
  }, [user]);

  const loadProfile = async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      const profile = await getUserProfile(user.uid);
      if (profile) {
        // Initialize form fields with current server data
        setUsername(profile.username || '');
        setBio(profile.bio || '');
        setInstagram(profile.instagram || '');
        setHomeTown(profile.homeTown || '');
        setClassYear(profile.classYear || '');
        
        // Store the original server data as the baseline for validation and rollback
        setOriginalProfile({
          username: profile.username || '',
          bio: profile.bio || '',
          instagram: profile.instagram || '',
          homeTown: profile.homeTown || '',
          classYear: profile.classYear || ''
        });
      }
    } catch (error) {
      console.error('Error loading profile:', error);
      Alert.alert('Error', 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  // Client-side validation functions
  const validateProfileUpdate = (updates: any, originalProfile: any) => {
    const errors: string[] = [];
    
    // Check if any fields actually changed
    let hasChanges = false;
    for (const [field, newValue] of Object.entries(updates)) {
      const currentValue = originalProfile[field];
      if (newValue !== currentValue) {
        hasChanges = true;
        break;
      }
    }
    
    if (!hasChanges) {
      errors.push("No changes detected in your profile");
    }
    
    return { isValid: errors.length === 0, errors };
  };

  const checkUsernameAvailability = async (username: string, currentUsername?: string) => {
    try {
      // If it's the same username, it's available to the current user
      if (currentUsername && username.toLowerCase() === currentUsername.toLowerCase()) {
        return true;
      }
      
      // Check if username exists in global collection
      const { getFirestore, doc, getDoc } = await import('@react-native-firebase/firestore');
      const db = getFirestore();
      const usernameDoc = await getDoc(doc(db, "usernames", username.toLowerCase()));
      return !usernameDoc.exists();
    } catch (error) {
      console.error('Error checking username availability:', error);
      return false; // Assume taken on error
    }
  };

  const handleSaveChanges = async () => {
    if (!user) return;

    const trimmedUsername = username.trim();
    const trimmedBio = bio.trim();
    const trimmedInstagram = instagram.trim();
    const trimmedHomeTown = homeTown.trim();

    // Prepare updates object
    const updates = {
      username: trimmedUsername,
      bio: trimmedBio,
      instagram: trimmedInstagram,
      homeTown: trimmedHomeTown,
      classYear: classYear,
    };

    // 1. Basic validation
    if (!trimmedUsername) {
      Alert.alert('Error', 'Username is required');
      return;
    }

    // 2. Check for actual changes
    if (!originalProfile) {
      Alert.alert('Error', 'Profile data not loaded. Please try again.');
      return;
    }

    const changeValidation = validateProfileUpdate(updates, originalProfile);
    if (!changeValidation.isValid) {
      Alert.alert('No Changes', changeValidation.errors.join(', '));
      return;
    }

    // 3. Check username availability if username is being updated
    if (trimmedUsername !== originalProfile.username) {
      const isAvailable = await checkUsernameAvailability(trimmedUsername, originalProfile.username);
      if (!isAvailable) {
        Alert.alert('Username Taken', 'This username is already taken. Please choose another one.');
        return;
      }
    }

    try {
      setSaving(true);
      
      // Call the Cloud Function for secure profile updates
      const functions = getFunctions();
      const updateUserProfileFunction = httpsCallable(functions, 'updateUserProfile');
      
      console.log('📤 Sending profile update to cloud function:', updates);
      const result = await updateUserProfileFunction({ updates });
      console.log('📥 Cloud function result:', result);
      
      // Update the original profile with the new values after successful update
      setOriginalProfile({
        username: trimmedUsername,
        bio: trimmedBio,
        instagram: trimmedInstagram,
        homeTown: trimmedHomeTown,
        classYear: classYear
      });
      
      Alert.alert('Success', 'Profile updated successfully!', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } catch (error: any) {
      console.error('Error updating profile:', error);
      console.error('Error structure:', {
        message: error?.message,
        code: error?.code,
        details: error?.details,
        fullError: error
      });
      
      // Handle specific error types
      let errorMessage = 'Failed to update profile. Please try again.';
      
      // Try different error structures
      if (error?.details?.message) {
        const serverMessage = error.details.message;
        if (serverMessage.includes("No changes detected")) {
          errorMessage = "No changes were detected in your profile.";
        } else if (serverMessage.includes("Username already taken")) {
          errorMessage = "This username is already taken. Please choose another one.";
        } else if (serverMessage.includes("Rate limit exceeded")) {
          errorMessage = "Too many updates. Please wait a moment before trying again.";
        } else if (serverMessage.includes("Invalid fields")) {
          errorMessage = "Invalid fields provided. Please check your input.";
        } else {
          errorMessage = serverMessage;
        }
      } else if (error?.message) {
        errorMessage = error.message;
      } else if (error?.code) {
        // Handle Firebase error codes
        switch (error.code) {
          case 'functions/unauthenticated':
            errorMessage = 'You must be logged in to update your profile.';
            break;
          case 'functions/invalid-argument':
            errorMessage = 'Invalid data provided. Please check your input.';
            break;
          case 'functions/not-found':
            errorMessage = 'Profile not found. Please try again.';
            break;
          case 'functions/already-exists':
            errorMessage = 'Username already taken. Please choose another one.';
            break;
          case 'functions/resource-exhausted':
            errorMessage = 'Too many updates. Please wait a moment before trying again.';
            break;
          case 'functions/internal':
            errorMessage = 'Server error. Please try again later.';
            break;
          case 'unavailable':
            errorMessage = 'Service temporarily unavailable. Please check your connection and try again.';
            break;
          default:
            errorMessage = `Error: ${error.code}`;
        }
      }
      
      Alert.alert('Error', errorMessage);
      
      // Revert form fields to original values if update failed
      if (originalProfile) {
        setUsername(originalProfile.username);
        setBio(originalProfile.bio);
        setInstagram(originalProfile.instagram);
        setHomeTown(originalProfile.homeTown);
        setClassYear(originalProfile.classYear);
      }
    } finally {
      setSaving(false);
    }
  };

  // Helper function to get character count color
  const getCharacterCountColor = (current: number, limit: number, minLength: number = 0) => {
    // Check if below minimum length
    if (minLength > 0 && current < minLength) {
      return 'rgba(255, 107, 107, 0.9)'; // Red when below minimum
    }
    
    const percentage = (current / limit) * 100;
    if (percentage >= 90) return 'rgba(255, 107, 107, 0.9)'; // Red when near limit
    if (percentage >= 75) return 'rgba(255, 193, 7, 0.9)'; // Yellow when approaching limit
    return 'rgba(255, 255, 255, 0.5)'; // Default color
  };

  // Helper function to render character counter
  const renderCharacterCounter = (current: number, limit: number, fieldName: string, minLength: number = 0) => {
    const isNearLimit = (current / limit) * 100 >= 75;
    const isBelowMin = minLength > 0 && current < minLength;
    
    return (
      <View style={styles.characterCounterContainer}>
        <Text style={[
          styles.characterCounterText,
          { color: getCharacterCountColor(current, limit, minLength) }
        ]}>
          {current}/{limit}
        </Text>
        {isBelowMin && (
          <Text style={styles.characterLimitWarning}>
            Minimum {minLength} characters required
          </Text>
        )}
        {!isBelowMin && isNearLimit && (
          <Text style={styles.characterLimitWarning}>
            {current === limit ? 'Character limit reached' : 'Approaching character limit'}
          </Text>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen 
        options={{ 
          headerShown: true,
          headerStyle: {
            backgroundColor: 'rgba(25, 25, 35, 0.95)',
          },
          headerTintColor: 'rgba(255, 107, 107, 0.9)',
          headerTitleStyle: {
            color: 'rgba(255, 255, 255, 0.95)',
            fontWeight: 'bold',
          },
          title: 'Edit Profile'
        }} 
      />
      <View style={styles.container}>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Required Fields */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Required</Text>
          
          {/* Username */}
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Username *</Text>
            <TextInput
              style={[
                styles.textInput,
                username.length >= CHARACTER_LIMITS.username && styles.textInputAtLimit
              ]}
              value={username}
              onChangeText={setUsername}
              placeholder="Enter username"
              placeholderTextColor="rgba(255, 255, 255, 0.4)"
              maxLength={CHARACTER_LIMITS.username}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {renderCharacterCounter(username.length, CHARACTER_LIMITS.username, 'username', 3)}
          </View>

          {/* Class Year */}
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Class Year *</Text>
            <View style={styles.pickerContainer}>
              {classYearOptions.map((option) => (
                <TouchableOpacity
                  key={option.value}
                  style={[
                    styles.pickerOption,
                    classYear === option.value && styles.pickerOptionSelected
                  ]}
                  onPress={() => setClassYear(option.value)}
                >
                  <Text style={[
                    styles.pickerOptionText,
                    classYear === option.value && styles.pickerOptionTextSelected
                  ]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {/* Additional Fields */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Additional</Text>
          
          {/* Bio */}
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Bio</Text>
            <TextInput
              style={[
                styles.textInput, 
                styles.textArea,
                bio.length >= CHARACTER_LIMITS.bio && styles.textInputAtLimit
              ]}
              value={bio}
              onChangeText={setBio}
              placeholder="Tell us about yourself..."
              placeholderTextColor="rgba(255, 255, 255, 0.4)"
              multiline
              numberOfLines={4}
              maxLength={CHARACTER_LIMITS.bio}
            />
            {renderCharacterCounter(bio.length, CHARACTER_LIMITS.bio, 'bio')}
          </View>

          {/* Instagram */}
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Instagram</Text>
            <View style={[
              styles.instagramInputContainer,
              instagram.length >= CHARACTER_LIMITS.instagram && styles.textInputAtLimit
            ]}>
              <Text style={styles.atSymbol}>@</Text>
              <TextInput
                style={styles.instagramTextInput}
                value={instagram}
                onChangeText={setInstagram}
                placeholder="username"
                placeholderTextColor="rgba(255, 255, 255, 0.4)"
                maxLength={CHARACTER_LIMITS.instagram}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            {renderCharacterCounter(instagram.length, CHARACTER_LIMITS.instagram, 'instagram')}
          </View>

          {/* Hometown */}
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Hometown</Text>
            <TextInput
              style={[
                styles.textInput,
                homeTown.length >= CHARACTER_LIMITS.homeTown && styles.textInputAtLimit
              ]}
              value={homeTown}
              onChangeText={setHomeTown}
              placeholder="Where are you from?"
              placeholderTextColor="rgba(255, 255, 255, 0.4)"
              maxLength={CHARACTER_LIMITS.homeTown}
            />
            {renderCharacterCounter(homeTown.length, CHARACTER_LIMITS.homeTown, 'homeTown')}
          </View>
        </View>

        {/* Save Button */}
        <TouchableOpacity
          style={[styles.saveButton, saving && styles.saveButtonDisabled]}
          onPress={handleSaveChanges}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="rgba(255, 255, 255, 0.9)" />
          ) : (
            <Text style={styles.saveButtonText}>Save Changes</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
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
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.3)',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  placeholder: {
    width: 36,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  fieldContainer: {
    marginBottom: 24,
  },
  fieldLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 8,
    shadowColor: 'rgba(215, 69, 69, 0.95)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  textInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 5,
  },
  textInputAtLimit: {
    borderColor: 'rgba(255, 107, 107, 0.8)',
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  characterCounterContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingHorizontal: 4,
  },
  characterCounterText: {
    fontSize: 12,
    fontWeight: '500',
  },
  characterLimitWarning: {
    fontSize: 11,
    color: 'rgba(255, 107, 107, 0.9)',
    fontWeight: '500',
    fontStyle: 'italic',
  },
  pickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pickerOption: {
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
  },
  pickerOptionSelected: {
    borderColor: 'rgba(255, 107, 107, 0.8)',
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
  },
  pickerOptionText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
  },
  pickerOptionTextSelected: {
    color: 'rgba(255, 255, 255, 0.9)',
  },
  saveButton: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 40,
    shadowColor: 'rgba(255, 107, 107, 0.5)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 18,
    fontWeight: 'bold',
  },
  sectionContainer: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'rgb(176, 166, 166)',
    marginBottom: 16,
    textAlign: 'left',
    shadowColor: 'rgba(215, 69, 69, 0.95)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  instagramInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  atSymbol: {
    fontSize: 18,
    color: 'rgba(255, 255, 255, 0.9)',
    fontWeight: 'bold',
    marginRight: 8,
  },
  instagramTextInput: {
    flex: 1,
    fontSize: 18,
    color: 'rgba(255, 255, 255, 0.9)',
    padding: 0,
  },
});
