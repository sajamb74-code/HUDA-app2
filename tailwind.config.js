import React, { useState, useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAccessToken } from '../../services/api';
import { registerForPushNotifications } from '../../services/pushNotifications';
import LanguageScreen from './LanguageScreen';
import OnboardingScreen from './OnboardingScreen';
import PhoneScreen from './PhoneScreen';
import RegisterScreen from './RegisterScreen';
import OtpScreen from './OtpScreen';
import CompleteProfileScreen from './CompleteProfileScreen';

type Screen = 'loading' | 'language' | 'onboarding' | 'phone' | 'register' | 'otp' | 'profile' | 'done';

interface Props {
  onAuthenticated: () => void;
}

export default function AuthNavigator({ onAuthenticated }: Props) {
  const [screen, setScreen]       = useState<Screen>('loading');
  const [phone, setPhone]         = useState('');
  const [expiresIn, setExpires]   = useState(300);
  const [isRegistering, setIsRegistering] = useState(false);

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (token) { onAuthenticated(); return; }
      
      const seenLanguage = await AsyncStorage.getItem('huda_lang_selected');
      if (!seenLanguage) {
        setScreen('language');
        return;
      }
      
      const seenOnboarding = await AsyncStorage.getItem('huda_onboarded');
      setScreen(seenOnboarding ? 'phone' : 'onboarding');
    })();
  }, []);

  async function handleLanguageDone(lang: 'ar' | 'en') {
    await AsyncStorage.setItem('huda_lang_selected', '1');
    setScreen('onboarding');
  }

  async function handleOnboardingDone() {
    await AsyncStorage.setItem('huda_onboarded', '1');
    setScreen('phone');
  }

  function handleOtpSent(p: string, exp: number, isRegister: boolean) {
    setPhone(p);
    setExpires(exp);
    setIsRegistering(isRegister);
    setScreen('otp');
  }

  function handleVerified(isNew: boolean) {
    if (isNew || isRegistering) { setScreen('profile'); return; }
    registerForPushNotifications();
    onAuthenticated();
  }

  function handleSwitchToRegister() {
    setScreen('register');
  }

  function handleSwitchToLogin() {
    setScreen('phone');
  }

  if (screen === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' }}>
        <ActivityIndicator size="large" color="#1B5E3B" />
      </View>
    );
  }

  if (screen === 'language')   return <LanguageScreen onDone={handleLanguageDone} />;
  if (screen === 'onboarding') return <OnboardingScreen onDone={handleOnboardingDone} />;
  if (screen === 'phone')      return <PhoneScreen onOtpSent={handleOtpSent} onSwitchToRegister={handleSwitchToRegister} />;
  if (screen === 'register')   return <RegisterScreen onOtpSent={handleOtpSent} onSwitchToLogin={handleSwitchToLogin} />;
  if (screen === 'otp')        return <OtpScreen phone={phone} expiresIn={expiresIn} onSuccess={handleVerified} />;
  if (screen === 'profile')    return <CompleteProfileScreen onDone={onAuthenticated} />;

  return null;
}
