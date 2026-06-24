import { useEffect } from 'react';
import { useRouter } from 'expo-router';

export default function Index() {
  const router = useRouter();

  useEffect(() => {
    // Redirect to sign-in screen
    router.replace('/(auth)/sign-in');
  }, []);

  return null;
}
