// app/u/[slug].tsx — Page publique accessible via /u/<slug>
import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Image,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../../lib/api';

interface SlugProfile {
  id: string;
  slug: string;
  full_name: string;
  objective_category: 'business' | 'love' | 'friendship' | null;
  objective_description: string | null;
  is_verified: boolean;
  is_online: boolean;
  avatar_url: string | null;
}

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/|www\.)/i;

function RenderTextWithVerifiedLinks({
  text,
  isVerified,
}: {
  text: string;
  isVerified: boolean;
}) {
  if (!isVerified) {
    return <Text style={styles.description}>{text}</Text>;
  }

  return (
    <Text style={styles.description}>
      {text.split(URL_SPLIT_REGEX).map((part, idx) => {
        if (URL_TEST_REGEX.test(part)) {
          const href = part.startsWith('http') ? part : `https://${part}`;
          return (
            <Text
              key={`l-${idx}`}
              style={styles.link}
              onPress={() => Linking.openURL(href).catch(() => {})}
            >
              {part}
            </Text>
          );
        }
        return <Text key={`t-${idx}`}>{part}</Text>;
      })}
    </Text>
  );
}

export default function PublicSlugProfileScreen() {
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug: string }>();

  const [profile, setProfile] = useState<SlugProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/profiles/public`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_by_slug', slug }),
        });
        const json = await res.json();
        if (!res.ok || !json.profile) {
          throw new Error(json.error || 'Profil introuvable.');
        }
        setProfile(json.profile);
      } catch (e: any) {
        setError(e.message || 'Profil introuvable.');
      } finally {
        setLoading(false);
      }
    };

    if (slug) load();
  }, [slug]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </SafeAreaView>
    );
  }

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.center}>
        <Ionicons name="person-remove-outline" size={46} color="#64748B" />
        <Text style={styles.errorText}>{error || 'Profil introuvable.'}</Text>
        <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace('/')}>
          <Text style={styles.homeBtnText}>Retour à l’accueil</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />
      <ScrollView contentContainerStyle={styles.container}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/')}>
          <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          <Text style={styles.backText}>Tous les profils</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <View style={styles.imageWrap}>
            {profile.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.image} resizeMode="contain" />
            ) : (
              <Text style={styles.initials}>
                {profile.full_name.slice(0, 2).toUpperCase()}
              </Text>
            )}
          </View>

          <View style={styles.nameRow}>
            <Text style={styles.name}>{profile.full_name}</Text>
            {profile.is_verified && (
              <Ionicons name="checkmark-circle" size={22} color="#3B82F6" style={{ marginLeft: 8 }} />
            )}
          </View>

          <View style={styles.box}>
            <Text style={styles.label}>OBJECTIF</Text>
            <RenderTextWithVerifiedLinks
              text={profile.objective_description || 'Aucune description.'}
              isVerified={profile.is_verified}
            />
          </View>

          <TouchableOpacity
            style={styles.chatBtn}
            onPress={() =>
              router.push({
                pathname: '/chat/[id]',
                params: {
                  id: profile.id,
                  name: profile.full_name,
                  verified: profile.is_verified ? '1' : '0',
                },
              })
            }
          >
            <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
            <Text style={styles.chatBtnText}>Envoyer un message</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#070E26' },
  center: {
    flex: 1,
    backgroundColor: '#070E26',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  container: {
    padding: 16,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  backText: { color: '#93C5FD', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  imageWrap: {
    width: '100%',
    height: 320,
    backgroundColor: '#040918',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 16,
  },
  image: { width: '100%', height: '100%' },
  initials: { color: '#FFFFFF', fontSize: 48, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', flexShrink: 1 },
  box: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
  },
  label: { color: '#F59E0B', fontSize: 11, fontWeight: '800', marginBottom: 6 },
  description: { color: '#F1F5F9', fontSize: 15, lineHeight: 22 },
  link: { color: '#60A5FA', textDecorationLine: 'underline', fontWeight: '700' },
  chatBtn: {
    marginTop: 18,
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  chatBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  errorText: { color: '#CBD5E1', fontSize: 15, marginTop: 12 },
  homeBtn: {
    marginTop: 16,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  homeBtnText: { color: '#FFFFFF', fontWeight: '700' },
});
