import { useState, useEffect } from 'react';
import { Button, TextInput, TouchableOpacity, Text, SafeAreaView, View, Alert, ActivityIndicator, ImageBackground, StyleSheet } from 'react-native';
import { getAuth, onAuthStateChanged, signInWithPhoneNumber, signOut } from '@react-native-firebase/auth';
import { getFirestore, collection, doc, getDoc } from '@react-native-firebase/firestore';
import { Stack, usePathname, useRouter } from 'expo-router';

const index = () => {
    // Local asset background image
    const backgroundImage = require('../../assets/images/unnamed-2.png');
    
    // If null, no SMS has been sent
    const [confirm, setConfirm] = useState<any>(null);
    const [code, setCode] = useState('');
    const [initializing, setInitializing] = useState(true);
    const [user, setUser] = useState<any>();
    const [phoneNumber, setPhoneNumber] = useState('');
    const [phoneError, setPhoneError] = useState('');
    const [checkingSchool, setCheckingSchool] = useState(false);
    const pathname = usePathname();
    const router = useRouter();
    useEffect(() => {
        if (pathname === "/firebaseauth/link") router.back();
    }, [pathname]);

    // Handle user state changes
    function handleAuthStateChanged(user: any) {
      console.log('Auth state changed:', user ? 'User signed in' : 'User signed out');
      setUser(user);
      if (initializing) setInitializing(false);
    }

    useEffect(() => {
      const subscriber = onAuthStateChanged(getAuth(), handleAuthStateChanged);
      return subscriber; // unsubscribe on unmount
    }, []);

    // E.164 regex: starts with +, then 10-15 digits
    const isValidPhoneNumber = (number: string) => /^\+[1-9]\d{9,14}$/.test(number);

    // After sign-in, check if user has a school set
    useEffect(() => {
      const checkSchool = async () => {
        console.log('Checking school for user:', user?.uid);
        if (user) {
          setCheckingSchool(true);
          try {
            const db = getFirestore();
            // Check new subcollection structure first
            const publicProfileRef = doc(db, 'users', user.uid, 'public', 'profile');
            const publicProfileSnap = await getDoc(publicProfileRef);
            
            if (publicProfileSnap.exists()) {
              const profileData = publicProfileSnap.data();
              if (!profileData?.school) {
                router.replace('/(auth)/choose-school');
              } else {
                // User has school, check if profile is complete
                if (!profileData.username || !profileData.photoPaths || profileData.photoPaths.length < 3) {
                  router.replace('/(tabs)/profile');
                } else {
                  // User is fully set up, go to tabs
                  router.replace('/(tabs)/Home');
                }
              }
            } else {
              // Fallback to old structure for backward compatibility
              const userDocRef = doc(collection(db, 'users'), user.uid);
              const docSnap = await getDoc(userDocRef);
              const data = docSnap.data();
              if (!data || !data.school) {
                router.replace('/(auth)/choose-school');
              } else {
                // User has school, check if profile is complete
                if (!data.username || !data.photoPaths || data.photoPaths.length < 3) {
                  router.replace('/(tabs)/profile');
                } else {
                  // User is fully set up, go to tabs
                  router.replace('/(tabs)/Home');
                }
              }
            }
          } catch (e) {
            console.error('Error checking user profile:', e);
            // On error, redirect to ChooseSchool
            router.replace('/(auth)/choose-school');
          } finally {
            setCheckingSchool(false);
          }
        } else {
          // User is null (logged out), reset checking state
          setCheckingSchool(false);
        }
      };
      checkSchool();
    }, [user]);

    // Helper to format US phone numbers as (XXX) XXX-XXXX
    function formatUSPhoneNumber(input: string) {
      // Remove all non-digit characters
      const digits = input.replace(/\D/g, '');
      if (digits.length <= 3) return digits;
      if (digits.length <= 6) return `(${digits.slice(0,3)}) ${digits.slice(3)}`;
      return `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6,10)}`;
    }

    // Handle phone input change
    function handlePhoneInputChange(text: string) {
      // Remove all non-digit characters
      let digits = text.replace(/\D/g, '');
      // Always start with +1
     /*  if (digits.startsWith('1')) {
        digits = digits.slice(1);
      } */
      // Only allow up to 10 digits for US number
      if (digits.length > 10) digits = digits.slice(0, 10);
      setPhoneNumber('+1' + digits);
      setFormattedPhone(formatUSPhoneNumber(digits));
    }

    // Add state for formatted phone
    const [formattedPhone, setFormattedPhone] = useState('');

    // Handle the button press
    async function handleSignInWithPhoneNumber() {
        if (!isValidPhoneNumber(phoneNumber)) {
            setPhoneError('Please enter a valid US phone number');
            return;
        }
        setPhoneError('');
        try {
            const confirmation = await signInWithPhoneNumber(getAuth(), phoneNumber);
            setConfirm(confirmation);
        } catch (e) {
            Alert.alert('Error', 'Failed to send SMS. Please try again.');
        }
    }

    async function confirmCode() {
        try {
        await confirm.confirm(code);
        } catch (error) {
        console.error('Invalid code.');
        }
    }
    console.log('Rendering index component:', { initializing, checkingSchool, user: !!user });
    
    if (initializing || checkingSchool) return <ActivityIndicator style={{ flex: 1 }} />;

    // If user is authenticated, show loading while redirecting
    if (user) {
        return <ActivityIndicator style={{ flex: 1 }} />;
    }

    if (!user) {
        if (!confirm) {
            return (
            <ImageBackground 
                source={backgroundImage}
                style={styles.backgroundImage}
                resizeMode="cover"
            >
                <Stack.Screen options={{ headerShown: false }} />
                <SafeAreaView style={styles.container}>
                    <View style={styles.headerContainer}>
                        <Text style={styles.collegeText}>College</Text>
                        <Text style={styles.knocksText}>Knocks</Text>
                    </View>
                    <View style={styles.contentContainer}>
                        <TextInput
                            style={[styles.textInput, { borderColor: phoneError ? 'red' : 'rgba(103, 120, 252, 0.8)' }]}
                            placeholder="Enter phone number"
                            placeholderTextColor="rgb(151, 147, 147)"
                            value={formattedPhone}
                            onChangeText={handlePhoneInputChange}
                            keyboardType="phone-pad"
                            autoCapitalize="none"
                        />
                        {phoneError ? <Text style={styles.errorText}>{phoneError}</Text> : null}
                        <TouchableOpacity
                            onPress={handleSignInWithPhoneNumber}
                            style={styles.signInButton}
                        >
                            <Text style={styles.signInButtonText}>Send Verification Code</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            </ImageBackground>
            );
        }
    
        return (
            <ImageBackground 
                source={backgroundImage}
                style={styles.backgroundImage}
                resizeMode="cover"
            >
                <Stack.Screen options={{ headerShown: false }} />
                <SafeAreaView style={styles.container}>
                    <View style={styles.headerContainer}>
                        <Text style={styles.collegeText}>College</Text>
                        <Text style={styles.knocksText}>Knocks</Text>
                    </View>
                    <View style={styles.contentContainer}>
                        <TextInput 
                            style={styles.textInput} 
                            value={code} 
                            onChangeText={text => setCode(text)} 
                            placeholder="Enter verification code"
                            placeholderTextColor="rgba(36, 33, 33, 0.7)"
                        />
                        <TouchableOpacity
                            onPress={() => confirmCode()}
                            style={styles.signInButton}
                        >
                            <Text style={styles.signInButtonText}>Confirm Code</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            </ImageBackground>
        );
    }

}

const styles = StyleSheet.create({
  backgroundImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.7)', // Dark overlay with slight purple tint
  },
  headerContainer: {
    paddingTop: 40,
    paddingBottom: 20,
    alignItems: 'center',
    marginTop: 20,
  },
  headerText: {
    fontSize: 42,
    fontWeight: '900',
    color: 'rgba(255, 255, 255, 0.95)',
    textShadowColor: 'rgba(107, 39, 241, 0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 25,
    letterSpacing: 4,
    fontFamily: 'System',
    textTransform: 'uppercase',
    // Multiple text shadows for glow effect
    shadowColor: 'rgba(255, 107, 107, 0.6)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 20,
  },
  collegeText: {
    fontSize: 28,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.9)',
    textShadowColor: 'rgba(107, 39, 241, 0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
    letterSpacing: 2,
    fontFamily: 'System',
    textTransform: 'uppercase',
    marginBottom: -5,
  },
  knocksText: {
    fontSize: 52,
    fontWeight: '900',
    color: 'rgba(255, 255, 255, 0.95)',
    textShadowColor: 'rgba(107, 39, 241, 0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 25,
    letterSpacing: 4,
    fontFamily: 'System',
    textTransform: 'uppercase',
    // Multiple text shadows for glow effect
    shadowColor: 'rgba(255, 107, 107, 0.6)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 20,
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  textInput: {
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    padding: 15,
    marginBottom: 15,
    width: 280,
    borderRadius: 12,
    fontSize: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    color: 'rgba(255, 255, 255, 0.9)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 5,
  },
  errorText: {
    color: 'rgba(255, 107, 107, 0.9)',
    marginBottom: 15,
    fontSize: 14,
    fontWeight: '500',
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.4)',
    shadowColor: 'rgba(255, 107, 107, 0.3)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
  },
  signInButton: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(164, 107, 255, 0.7)',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 220,
    shadowColor: 'rgba(255, 107, 107, 0.5)',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  signInButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default index;