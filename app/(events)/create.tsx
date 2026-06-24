import { FontAwesome5 } from "@expo/vector-icons";
import DateTimePicker from '@react-native-community/datetimepicker';
import auth from '@react-native-firebase/auth';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View, Image } from "react-native";
import AtTheDoorBadge from "../../components/exclusivityBadges/AtTheDoorBadge";
import OnTheListBadge from "../../components/exclusivityBadges/OnTheListBadge";
import OpenInviteBadge from "../../components/exclusivityBadges/OpenInviteBadge";
import EventTypeBadge from '../../components/EventTypeBadge';
import { createEvent as createEventService } from '../../services/eventService';
import { getUserProfile } from '../../services/profileService';
import { EventType, ExclusivityType } from "../../types/type";
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { eventTypeBadgeProps } from '../../constants/EventTypes';
import { VALIDATION_LIMITS, getCharacterCountText, getCharacterCountColor } from '../../constants/ValidationLimits';



const badgeOptions = Object.keys(eventTypeBadgeProps).map((key) => ({
  key,
  label: eventTypeBadgeProps[key].label,
  badgeProps: eventTypeBadgeProps[key],
}));

//Exclusivity Badges
const exclusivityOptions = [
  { key: 'Open Invite', label: 'Everyone is welcome', Component: OpenInviteBadge },
  { key: 'At the Door', label: 'Generally open, but knocking required', Component: AtTheDoorBadge },
  { key: 'On the List', label: 'Knocks accepted with discretion', Component: OnTheListBadge },
];

// Helper to chunk the badgeOptions array into rows of 3
function chunkArray(array: any[], size: number) {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}

const user = auth().currentUser;

const NewPostScreen = () => {
    const [new_title, setNewTitle] = useState('');
    const [new_description, setNewDescription] = useState('');
    const [new_location, setNewLocation] = useState('');
    const [selectedBadge, setSelectedBadge] = useState<string | null>(null);
    const [eventTime, setEventTime] = useState(new Date());
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [visibilitySettings, setVisibilitySettings] = useState({
        showLocationPublic: true,
        showTimePublic: true,
        showAcceptedCountPublic: false,
    });

    const badgeRows = chunkArray(badgeOptions, 3);
    const exclusivityRows = chunkArray(exclusivityOptions, 3);
    const [selectedExclusivity, setSelectedExclusivity] = useState<string | null>(null);
    const [additionalInfoForAccepted, setAdditionalInfoForAccepted] = useState('');
    
    // Photo selection state
    const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
    const [photoLoading, setPhotoLoading] = useState(false);

    // Helper functions to simplify conditional rendering
    const isExclusiveEvent = selectedExclusivity === 'At the Door' || selectedExclusivity === 'On the List';
    const isOpenInvite = selectedExclusivity === 'Open Invite';
    const hasExclusivitySelected = !!selectedExclusivity;
    

    


    // Photo selection function with client-side validation
    const handleSelectPhoto = async () => {
        if (!user) return;
        
        try {
            // Request permissions
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert('Permission needed', 'Please grant permission to access your photo library.');
                return;
            }
            
            // Launch image picker
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: false,
                quality: 0.85, // Match server-side quality
            });
            
            if (!result.canceled && result.assets && result.assets.length > 0) {
                const selectedUri = result.assets[0].uri;
                
                // Client-side validation
                try {
                    // Check file size
                    const fileInfo = await FileSystem.getInfoAsync(selectedUri);
                    const fileSize = fileInfo.exists && 'size' in fileInfo ? fileInfo.size : 0;
                    const maxSize = 10 * 1024 * 1024; // 10MB
                    
                    if (fileSize > maxSize) {
                        Alert.alert(
                            'File Too Large', 
                            'Photo must be less than 10MB. Please select a smaller image.',
                            [{ text: 'OK' }]
                        );
                        return;
                    }
                    
                    // Check file extension
                    const fileExtension = selectedUri.split('.').pop()?.toLowerCase();
                    const allowedExtensions = ['jpg', 'jpeg', 'png'];
                    
                    if (!fileExtension || !allowedExtensions.includes(fileExtension)) {
                        Alert.alert(
                            'Invalid File Type', 
                            'Only JPEG and PNG images are allowed. Please select a different image.',
                            [{ text: 'OK' }]
                        );
                        return;
                    }
                    
                    // All validation passed
                    setSelectedPhoto(selectedUri);
                    console.log('✅ Photo selected and validated:', {
                        size: `${(fileSize / 1024 / 1024).toFixed(2)}MB`,
                        type: fileExtension
                    });
                    
                } catch (validationError) {
                    console.error('Error validating photo:', validationError);
                    Alert.alert(
                        'Validation Error', 
                        'Unable to validate the selected image. Please try again.',
                        [{ text: 'OK' }]
                    );
                }
            }
        } catch (error) {
            console.error('Error picking image:', error);
            Alert.alert('Error', 'Failed to pick image. Please try again.');
        }
    };

    // Remove photo function
    const handleRemovePhoto = () => {
        setSelectedPhoto(null);
    };



    return (
        <ScrollView style={styles.container}>
            <Stack.Screen
                options={{
                    title: 'Create Event',
                    headerStyle: {
                        backgroundColor: 'rgba(15, 15, 20, 0.95)',
                    },
                    headerTintColor: 'rgba(255, 107, 107, 0.9)',
                    headerTitleStyle: {
                        color: 'rgba(255, 255, 255, 0.9)',
                    },
                    headerBackTitle: '',
                    headerBackButtonDisplayMode: 'minimal',
                    headerShadowVisible: false,
                }}
            />
            <View style={styles.form}>
                <View style={styles.labelContainer}>
                    <Text style={styles.label}>Title</Text>
                    <Text style={[styles.characterCount, { color: getCharacterCountColor(new_title.length, VALIDATION_LIMITS.title) }]}>
                        {getCharacterCountText(new_title.length, VALIDATION_LIMITS.title)}
                    </Text>
                </View>
                <TextInput
                    style={styles.input}
                    value={new_title}
                    onChangeText={setNewTitle}
                    placeholder="Enter post title"
                    placeholderTextColor="rgba(255, 255, 255, 0.4)"
                    maxLength={VALIDATION_LIMITS.title}
                />
            <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
            <View >
                <Text style={styles.label}>Event Type</Text>
                <View style={styles.badgeGrid}>
                    {badgeRows.map((row, rowIndex) => (
                        <View key={rowIndex} style={styles.badgeRow}>
                            {row.map((item) => {
                                const isSelected = selectedBadge === item.key;
                                return (
                                    <TouchableOpacity
                                        key={item.key}
                                        style={[
                                            styles.badgeOption,
                                            isSelected && styles.badgeOptionSelected,
                                        ]}
                                        onPress={() => setSelectedBadge(item.key === selectedBadge ? null : item.key)}
                                    >
                                        <EventTypeBadge {...item.badgeProps} />
                                    </TouchableOpacity>
                                );
                            })}
                            {row.length < 3 &&
                                Array.from({ length: 3 - row.length }).map((_, idx) => (
                                    <View key={`empty-${idx}`} style={styles.badgeOption} />
                                ))}
                        </View>
                    ))}
                </View>
            </View>

            <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
            <View >
                <Text style={styles.label}>Exclusivity</Text>
                <View style={styles.badgeGrid}>
                    {exclusivityRows.map((row, rowIndex) => (
                        <View key={rowIndex} style={styles.badgeRow}>
                            {row.map((item) => {
                                const BadgeComponent = item.Component;
                                const isSelected = selectedExclusivity === item.key;
                                return (
                                    <TouchableOpacity
                                        key={item.key}
                                        style={[
                                            styles.badgeOption,
                                            isSelected && styles.badgeOptionSelected,
                                        ]}
                                        onPress={() => {
                                            const newExclusivity = item.key === selectedExclusivity ? null : item.key;
                                            setSelectedExclusivity(newExclusivity);
                                            
                                            // Clear additional info if switching to Open Invite
                                            if (newExclusivity === 'Open Invite' || newExclusivity === null) {
                                                setAdditionalInfoForAccepted('');
                                            }
                                        }}
                                    >
                                        <BadgeComponent />
                                    </TouchableOpacity>
                                );
                            })}
                            {row.length < 3 &&
                                Array.from({ length: 3 - row.length }).map((_, idx) => (
                                    <View key={`empty-${idx}`} style={styles.badgeOption} />
                                ))}
                        </View>
                    ))}
                </View>
            </View>

            {/* Additional Info for Accepted Requestees - only show for "At the Door" or "On the List" */}
            {(selectedExclusivity === 'At the Door' || selectedExclusivity === 'On the List') && (
                <View style={{ marginTop: 16 }}>
                    <View style={styles.labelContainer}>
                        <Text style={styles.label}>Additional Info for Accepted Requestees (Optional)</Text>
                        <Text style={[styles.characterCount, { color: getCharacterCountColor(additionalInfoForAccepted.length, VALIDATION_LIMITS.rsvpDetails) }]}>
                            {getCharacterCountText(additionalInfoForAccepted.length, VALIDATION_LIMITS.rsvpDetails)}
                        </Text>
                    </View>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        value={additionalInfoForAccepted}
                        onChangeText={setAdditionalInfoForAccepted}
                        placeholder="Enter additional information for accepted requestees (optional)..."
                        placeholderTextColor="rgba(255, 255, 255, 0.4)"
                        multiline
                        numberOfLines={4}
                        maxLength={VALIDATION_LIMITS.rsvpDetails}
                    />
                </View>
            )}



            <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                <View style={styles.labelContainer}>
                    <Text style={styles.label}>Description</Text>
                    <Text style={[styles.characterCount, { color: getCharacterCountColor(new_description.length, VALIDATION_LIMITS.description) }]}>
                        {getCharacterCountText(new_description.length, VALIDATION_LIMITS.description)}
                    </Text>
                </View>
                <TextInput
                    style={[styles.input, styles.textArea]}
                    value={new_description}
                    onChangeText={setNewDescription}
                    placeholder="What's happening?"
                    placeholderTextColor="rgba(255, 255, 255, 0.4)"
                    multiline
                    numberOfLines={4}
                    maxLength={VALIDATION_LIMITS.description}
                />
            
            {/* Photo Selection Section */}
            <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
            <View>
                <Text style={styles.label}>Event Photo (Optional)</Text>
                <Text style={styles.photoSubtext}>Add a photo to make your event stand out</Text>
                
                {selectedPhoto ? (
                    <View style={styles.photoPreviewContainer}>
                        <Image
                            source={{ uri: selectedPhoto }}
                            style={styles.photoPreview}
                            resizeMode="contain"
                        />
                        <View style={styles.photoValidationBadge}>
                            <FontAwesome5 name="check-circle" size={12} color="#4CAF50" />
                            <Text style={styles.photoValidationText}>Valid</Text>
                        </View>
                        <TouchableOpacity 
                            style={styles.removePhotoButton} 
                            onPress={handleRemovePhoto}
                        >
                            <FontAwesome5 name="times" size={16} color="white" />
                        </TouchableOpacity>
                    </View>
                ) : (
                    <TouchableOpacity 
                        style={styles.addPhotoButton} 
                        onPress={handleSelectPhoto}
                    >
                        <FontAwesome5 name="camera" size={24} color="rgba(255, 255, 255, 0.6)" />
                        <Text style={styles.addPhotoText}>Add Event Photo</Text>
                    </TouchableOpacity>
                )}
            </View>
            
            <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                <View style={styles.labelContainer}>
                    <Text style={styles.label}>Location</Text>
                    <Text style={[styles.characterCount, { color: getCharacterCountColor(new_location.length, VALIDATION_LIMITS.publicLocation) }]}>
                        {getCharacterCountText(new_location.length, VALIDATION_LIMITS.publicLocation)}
                    </Text>
                </View>
                <TextInput
                    style={styles.input}
                    value={new_location}
                    onChangeText={setNewLocation}
                    placeholder="Where is this happening?"
                    placeholderTextColor="rgba(255, 255, 255, 0.4)"
                    maxLength={VALIDATION_LIMITS.publicLocation}
                />
                <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                <Text style={styles.label}>Event Time</Text>
                <TouchableOpacity
                    style={styles.input}
                    onPress={() => setShowTimePicker(true)}
                >
                    <Text style={{ color: 'rgba(255, 255, 255, 0.9)' }}>
                        {eventTime
                          ? eventTime.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                          : 'Select event date and time'}
                    </Text>
                </TouchableOpacity>
                {showTimePicker && (
                    <View>
                        <DateTimePicker
                            value={eventTime}
                            mode="datetime"
                            display={Platform.OS === 'ios' ? 'inline' : 'default'}
                            onChange={(event, selectedDate) => {
                                if (Platform.OS === 'android') {
                                    setShowTimePicker(false);
                                    if (selectedDate) setEventTime(selectedDate);
                                } else if (Platform.OS === 'ios' && selectedDate) {
                                    setEventTime(selectedDate);
                                }
                            }}
                            minimumDate={new Date()}
                            maximumDate={new Date(Date.now() + 13 * 24 * 60 * 60 * 1000)} // 13 days from now
                        />
                        {Platform.OS === 'ios' && (
                            <TouchableOpacity
                                style={{ alignSelf: 'flex-end', margin: 8, padding: 8 }}
                                onPress={() => setShowTimePicker(false)}
                            >
                                <Text style={{ color: '#007AFF', fontWeight: 'bold' }}>Done</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}
                
                <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                
                <Text style={styles.label}>Privacy Settings</Text>
                {!hasExclusivitySelected && (
                    <Text style={styles.disabledMessage}>
                        Please select an exclusivity badge above to configure privacy settings
                    </Text>
                )}
                {isOpenInvite && (
                    <Text style={styles.disabledMessage}>
                        Privacy settings disabled for Open Invite events. All information is public by default.
                    </Text>
                )}

                {/* Location Privacy */}
                {isExclusiveEvent && (
                    <View style={[styles.privacyRow, !hasExclusivitySelected && styles.disabledRow]}>
                        <View style={styles.privacyLabelContainer}>
                            <Text style={[styles.privacyLabel, !hasExclusivitySelected && styles.disabledText]}>Public Location</Text>
                            <TouchableOpacity 
                                style={styles.infoButton}
                                onPress={() => Alert.alert(
                                    "Location Privacy",
                                    "When enabled, the event location will be visible to everyone. When disabled, only invited users can see the location."
                                )}
                            >
                                <FontAwesome5 name="info-circle" size={16} color={!hasExclusivitySelected ? "rgba(255, 255, 255, 0.3)" : "rgba(255, 255, 255, 0.6)"} />
                            </TouchableOpacity>
                        </View>
                        <Switch
                            value={visibilitySettings.showLocationPublic}
                            onValueChange={(value) => setVisibilitySettings(prev => ({...prev, showLocationPublic: value}))}
                            trackColor={{ false: '#767577', true: '#81b0ff' }}
                            thumbColor={visibilitySettings.showLocationPublic ? '#007AFF' : '#f4f3f4'}
                            disabled={!hasExclusivitySelected}
                        />
                    </View>
                )}

                {/* Time Privacy */}
                {isExclusiveEvent && (
                    <View style={[styles.privacyRow, !hasExclusivitySelected && styles.disabledRow]}>
                        <View style={styles.privacyLabelContainer}>
                            <Text style={[styles.privacyLabel, !hasExclusivitySelected && styles.disabledText]}>Public Time</Text>
                            <TouchableOpacity 
                                style={styles.infoButton}
                                onPress={() => Alert.alert(
                                    "Time Privacy",
                                    "When enabled, the event time will be visible to everyone. When disabled, only invited users can see the time."
                                )}
                            >
                                <FontAwesome5 name="info-circle" size={16} color={!hasExclusivitySelected ? "rgba(255, 255, 255, 0.3)" : "rgba(255, 255, 255, 0.6)"} />
                            </TouchableOpacity>
                        </View>
                        <Switch
                            value={visibilitySettings.showTimePublic}
                            onValueChange={(value) => setVisibilitySettings(prev => ({...prev, showTimePublic: value}))}
                            trackColor={{ false: '#767577', true: '#81b0ff' }}
                            thumbColor={visibilitySettings.showTimePublic ? '#007AFF' : '#f4f3f4'}
                            disabled={!hasExclusivitySelected}
                        />
                    </View>
                )}
                
                <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                
                {/* Host Settings Section */}
                <Text style={styles.label}>Host Settings</Text>
                {!hasExclusivitySelected && (
                    <Text style={styles.disabledMessage}>
                        Please select an exclusivity badge above to configure host settings
                    </Text>
                )}
                {isOpenInvite && (
                    <Text style={styles.disabledMessage}>
                        Host settings disabled for Open Invite events. Choose "At the Door" or "On the List" to access these settings.
                    </Text>
                )}
                
                {/* Visibility Settings */}
                {isExclusiveEvent && (
                    <View style={[styles.sectionHeader, !hasExclusivitySelected && styles.disabledRow]}>
                        <Text style={[styles.sectionTitle, !hasExclusivitySelected && styles.disabledText]}>Visibility Settings</Text>
                    </View>
                )}
                
                {/* Show Accepted Count Public */}
                {isExclusiveEvent && (
                    <View style={[styles.privacyRow, !hasExclusivitySelected && styles.disabledRow]}>
                        <View style={styles.privacyLabelContainer}>
                            <Text style={[styles.privacyLabel, !hasExclusivitySelected && styles.disabledText]}>Show Accepted Count Public</Text>
                            <TouchableOpacity 
                                style={styles.infoButton}
                                onPress={() => Alert.alert(
                                    "Accepted Count Visibility",
                                    "When enabled, everyone can see how many people have been accepted to your event."
                                )}
                            >
                                <FontAwesome5 name="info-circle" size={16} color={!hasExclusivitySelected ? "rgba(255, 255, 255, 0.3)" : "rgba(255, 255, 255, 0.6)"} />
                            </TouchableOpacity>
                        </View>
                        <Switch
                            value={visibilitySettings.showAcceptedCountPublic}
                            onValueChange={(value) => setVisibilitySettings(prev => ({...prev, showAcceptedCountPublic: value}))}
                            trackColor={{ false: '#767577', true: '#81b0ff' }}
                            thumbColor={visibilitySettings.showAcceptedCountPublic ? '#007AFF' : '#f4f3f4'}
                            disabled={!hasExclusivitySelected}
                        />
                    </View>
                )}



                {/* Private Settings */}
                {isExclusiveEvent && (
                    <View style={[styles.sectionHeader, !hasExclusivitySelected && styles.disabledRow]}>
                        <Text style={[styles.sectionTitle, !hasExclusivitySelected && styles.disabledText]}>Private Settings</Text>
                        <Text style={[styles.sectionSubtitle, !hasExclusivitySelected && styles.disabledText]}>
                            Note: Approval requirements are automatically set based on exclusivity. 
                            "At the Door" and "On the List" events require manual approval.
                        </Text>
                    </View>
                )}
                





                
                <View style={{ height: 1, backgroundColor: 'black', marginVertical: 20,}} />
                
                <TouchableOpacity 
                    style={styles.submitButton}
                    onPress={async () => {
                        console.log('Form validation check:', {
                            title: new_title,
                            description: new_description,
                            location: new_location,
                            badge: selectedBadge,
                            exclusivity: selectedExclusivity,
                            additionalInfo: additionalInfoForAccepted,
                                                            visibilitySettings: isOpenInvite ? {
                                    showTimePublic: true,
                                    showLocationPublic: true,
                                    showAcceptedCountPublic: false,
                                    showAttendingListToPublic: false,
                                    showAttendingListToGuests: false
                                } : visibilitySettings
                        });
                        
                        if (!new_title || !new_description || !new_location || !selectedBadge || !selectedExclusivity) {
                            Alert.alert('Please fill in all required fields');
                            return;
                        }
                        const user = auth().currentUser;
                        if (!user) {
                            Alert.alert('You must be logged in to create a post');
                            return;
                        }
                        
                        try {
                            setPhotoLoading(true);
                            
                            // Convert photo URI to base64 if selected
                            
                            
                            // Prepare unified event data - server will handle differences based on exclusivity
                            const eventData = {
                                title: new_title,
                                description: new_description,
                                type: selectedBadge as EventType,
                                exclusivity: selectedExclusivity as ExclusivityType,
                                location: new_location,
                                eventTime: eventTime.toISOString(),
                                photo: selectedPhoto || undefined,
                                // Additional fields for exclusive events (ignored by Open Invite)
                                rsvpDetails: additionalInfoForAccepted?.trim() || '',
                                visibilitySettings: selectedExclusivity === 'Open Invite' ? {
                                    showTimePublic: true,
                                    showLocationPublic: true,
                                    showAcceptedCountPublic: false,
                                } : visibilitySettings
                            };
                            
                            // Call the unified event service
                            console.log(`🚀 Creating ${selectedExclusivity} event with data:`, {
                                ...eventData,
                                photo: eventData.photo ? '[BASE64_PHOTO_DATA]' : undefined
                            });
                            const docId = await createEventService(eventData);
                            console.log(`✅ ${selectedExclusivity} event created successfully with ID:`, docId);
                            

                            
                            router.replace({ pathname: '/(tabs)/Home', params: { refresh: 'true' } });
                        } catch (error) {
                            console.error('Error creating event:', error);
                            
                            if (error instanceof Error) {
                                // Show the actual error message to the user
                                Alert.alert('Error Creating Event', error.message);
                            } else {
                                Alert.alert('Error', 'Failed to create post. Please try again.');
                            }
                        } finally {
                            setPhotoLoading(false);
                        }
                    }}
                >
                    <Text style={styles.submitButtonText}>
                        {photoLoading ? 'Creating Post...' : 'Create Post'}
                    </Text>
                </TouchableOpacity>
            </View>
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: 'rgba(25, 25, 35, 0.95)',
    },
    form: {
        padding: 16,
    },
    label: {
        fontSize: 16,
        fontWeight: '600',
        marginBottom: 8,
        color: 'rgba(255, 255, 255, 0.9)',
    },
    labelContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    characterCount: {
        fontSize: 12,
        fontWeight: '500',
    },
    input: {
        borderWidth: 2,
        borderColor: 'rgba(147, 112, 219, 0.6)',
        borderRadius: 12,
        padding: 12,
        fontSize: 16,
        marginBottom: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        color: 'rgba(255, 255, 255, 0.9)',
        shadowColor: 'rgba(147, 112, 219, 0.3)',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 8,
        elevation: 5,
    },
    textArea: {
        height: 100,
        textAlignVertical: 'top',
        ...Platform.select({
            ios: {
                paddingTop: 12,
            },
        }),
    },
    submitButton: {
        backgroundColor: 'rgba(255, 107, 107, 0.8)',
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
        marginTop: 16,
        borderWidth: 2,
        borderColor: 'rgba(255, 107, 107, 0.7)',
        shadowColor: 'rgba(255, 107, 107, 0.4)',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 6,
        elevation: 5,
    },
    submitButtonText: {
        color: 'rgba(255, 255, 255, 0.95)',
        fontSize: 16,
        fontWeight: '600',
    },
    badgeGrid: {
        paddingBottom: 16,
    },
    badgeRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    badgeOption: {
        flex: 1,
        margin: 6,
        padding: 8,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: 'rgba(147, 112, 219, 0.6)',
        alignItems: 'center',
        backgroundColor: 'rgba(25, 25, 35, 0.9)',
        minWidth: 0,
        shadowColor: 'rgba(147, 112, 219, 0.3)',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 8,
        elevation: 5,
    },
    badgeOptionSelected: {
        borderColor: 'rgba(127, 107, 255, 0.8)',
        backgroundColor: 'rgba(107, 54, 242, 0.9)',
        shadowColor: 'rgba(255, 107, 107, 0.4)',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 6,
    },
    privacyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginVertical: 8,
        paddingHorizontal: 16,
        backgroundColor: 'rgba(25, 25, 35, 0.8)',
        borderRadius: 12,
        paddingVertical: 12,
        borderWidth: 1,
        borderColor: 'rgba(147, 112, 219, 0.3)',
    },
    privacyLabelContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    privacyLabel: {
        fontSize: 16,
        color: 'rgba(255, 255, 255, 0.9)',
    },
    infoButton: {
        padding: 4,
    },

    photoSubtext: {
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.6)',
        marginTop: 4,
        marginBottom: 16,
    },
    photoPreviewContainer: {
        position: 'relative',
        width: '100%',
        height: 150,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(147, 112, 219, 0.3)',
    },
    photoPreview: {
        width: '100%',
        height: '100%',
        borderRadius: 12,
    },
    removePhotoButton: {
        position: 'absolute',
        top: 8,
        right: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.2)',
        borderRadius: 15,
        width: 30,
        height: 30,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.5)',
    },
    photoValidationBadge: {
        position: 'absolute',
        top: 8,
        left: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(76, 175, 80, 0.9)',
        borderRadius: 12,
        paddingHorizontal: 8,
        paddingVertical: 4,
    },
    photoValidationText: {
        fontSize: 12,
        fontWeight: '600',
        color: 'white',
        marginLeft: 4,
    },
    sectionHeader: {
        marginTop: 16,
        marginBottom: 8,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: '600',
        color: 'rgba(255, 255, 255, 0.7)',
        textTransform: 'uppercase',
        letterSpacing: 1,
    },
    sectionSubtitle: {
        fontSize: 12,
        color: 'rgba(255, 255, 255, 0.5)',
        marginTop: 4,
        fontStyle: 'italic',
    },
    disabledRow: {
        opacity: 0.5,
    },
    disabledText: {
        color: 'rgba(255, 255, 255, 0.3)',
    },
    disabledInput: {
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderColor: 'rgba(147, 112, 219, 0.2)',
    },
    disabledMessage: {
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.5)',
        fontStyle: 'italic',
        textAlign: 'center',
        marginVertical: 10,
        paddingHorizontal: 20,
    },
    addPhotoButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: 'rgba(147, 112, 219, 0.6)',
        backgroundColor: 'rgba(25, 25, 35, 0.9)',
        marginTop: 16,
        marginBottom: 16,
    },
    addPhotoText: {
        marginLeft: 10,
        color: 'rgba(255, 255, 255, 0.6)',
        fontSize: 16,
    },
});

export default NewPostScreen;