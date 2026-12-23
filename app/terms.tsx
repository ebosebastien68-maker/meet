// app/terms.tsx : règles, conditions et confidentialité de MEET
import React, { useRef } from 'react';
import { Linking, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

const CONTACT_URL = 'https://contact-me-buisness.world/meet';

type TermSection = {
  title: string;
  paragraphs: string[];
};

export default function TermsScreen({ onBack }: { onBack?: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const positions = useRef<number[]>([]);

  const goBack = () => {
    if (onBack) onBack();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const rawSections = t('terms.sections', { returnObjects: true });
  const sections: TermSection[] = Array.isArray(rawSections) ? (rawSections as TermSection[]) : [];

  return (
    <SafeAreaView style={styles.page}>
      {!onBack && <Stack.Screen options={{ headerShown: false }} />}
      <Text style={styles.back} onPress={goBack}>
        {t('terms.back')}
      </Text>
      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('terms.title')}</Text>
        <Text style={styles.date}>{t('terms.date')}</Text>
        <Text style={styles.heading}>{t('terms.toc')}</Text>
        {sections.map((section, i) => (
          <Text
            key={section.title}
            style={styles.link}
            onPress={() => scroll.current?.scrollTo({ y: positions.current[i] ?? 0 })}
          >
            {section.title}
          </Text>
        ))}
        {sections.map((section, i) => (
          <View
            key={section.title}
            onLayout={(e) => {
              positions.current[i] = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.heading}>{section.title}</Text>
            {section.paragraphs.map((p, pIdx) => (
              <Text key={`${i}-${pIdx}`} style={styles.body}>
                {p}
              </Text>
            ))}
          </View>
        ))}
        <Text style={styles.heading}>{t('terms.contactHeading')}</Text>
        <Text style={styles.link} onPress={() => Linking.openURL(CONTACT_URL)}>
          {CONTACT_URL}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050B1E' },
  back: { color: '#93C5FD', fontSize: 16, fontWeight: '800', padding: 16 },
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  date: { color: '#94A3B8', fontSize: 12, marginTop: 6 },
  heading: { color: '#FBBF24', fontSize: 16, fontWeight: '800', marginTop: 24, marginBottom: 8 },
  body: { color: '#CBD5E1', fontSize: 14, lineHeight: 23, marginBottom: 8 },
  link: { color: '#93C5FD', fontSize: 14, lineHeight: 26 },
});
