// components/InstallPrompt.tsx
import React, { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
const INSTALLED_KEY = 'meet_pwa_installed';

// Écouté dès le chargement : l'événement peut arriver avant l'affichage
let deferredPrompt: any = null;
const listeners = new Set<() => void>();

if (isWeb) {
  window.addEventListener('beforeinstallprompt', (e: any) => {
    e.preventDefault();
    deferredPrompt = e;
    try { localStorage.removeItem(INSTALLED_KEY); } catch {}
    listeners.forEach((notify) => notify());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    try { localStorage.setItem(INSTALLED_KEY, '1'); } catch {}
    listeners.forEach((notify) => notify());
  });
}

function isInstalled() {
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if ((window.navigator as any).standalone) return true; // iPhone
  try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch { return false; }
}

export default function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (!isWeb) return;
    const update = () => setVisible(!isInstalled());
    listeners.add(update);
    const timer = setTimeout(update, 1500);
    return () => {
      clearTimeout(timer);
      listeners.delete(update);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) {
      setHelp(true);
      return;
    }
    const event = deferredPrompt;
    deferredPrompt = null;
    event.prompt();
    await event.userChoice;
    setVisible(false);
  };

  const isIOS = isWeb && /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Installez MEET</Text>
          <Text style={styles.text}>
            {help
              ? isIOS
                ? 'Dans Safari, touchez Partager, puis « Sur l’écran d’accueil ».'
                : 'Ouvrez le menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
              : 'Ajoutez MEET à votre écran d’accueil pour la retrouver facilement.'}
          </Text>
          {!help && (
            <TouchableOpacity style={styles.button} onPress={install}>
              <Text style={styles.buttonText}>Installer</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.later} onPress={() => setVisible(false)}>
            <Text style={styles.laterText}>Plus tard</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(5, 11, 30, 0.7)', padding: 16 },
  card: { backgroundColor: '#0D1B4B', borderRadius: 20, padding: 22 },
  title: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  text: { color: '#CBD5E1', fontSize: 14, lineHeight: 21, marginTop: 8 },
  button: { backgroundColor: '#3B82F6', borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 18 },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
  later: { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  laterText: { color: '#94A3B8', fontWeight: '600' },
});
