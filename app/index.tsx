// app/index.tsx : démarrage de MEET
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack } from 'expo-router';
import FeedScreen from '../components/FeedScreen';
import InstallPrompt from '../components/InstallPrompt';
import { isTokenExpired } from '../lib/session';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

export default function Index() {
  const [ready, setReady] = useState(false);

  // Token expiré : on déconnecte AVANT d'afficher l'accueil
  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        const token = stored ? JSON.parse(stored)?.access_token : null;
        if (token && isTokenExpired(token)) {
          await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        // Stockage illisible : l'accueil s'en charge
      } finally {
        setReady(true);
      }
    })();
  }, []);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {ready ? (
        <>
          <FeedScreen />
          <InstallPrompt />
        </>
      ) : (
        <ActivityIndicator style={styles.root} size="large" color="#3B82F6" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050B1E' },
});
