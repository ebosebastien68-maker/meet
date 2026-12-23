// app/presentation.tsx (MEETPresentation)
import React from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  Image,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

// Chemin relatif : ce fichier et image.png sont tous deux dans app/
const PLATFORM_IMAGE = require('./image.png');

const COLORS = {
  background: '#F6F7FC',
  navy: '#101B3D',
  purple: '#6D28D9',
  purpleSoft: '#F0EAFE',
  text: '#202943',
  muted: '#68738D',
  white: '#FFFFFF',
  border: '#E7EAF2',
  blueSoft: '#EAF2FF',
  pinkSoft: '#FFF0F6',
  greenSoft: '#EAF8F1',
  amberSoft: '#FFF5E5',
};

type InfoCardProps = {
  symbol: string;
  title: string;
  description: string;
  tint?: string;
};

function InfoCard({ symbol, title, description, tint = COLORS.purpleSoft }: InfoCardProps) {
  return (
    <View style={styles.infoCard}>
      <View style={[styles.symbolBox, { backgroundColor: tint }]}>
        <Text style={styles.symbol}>{symbol}</Text>
      </View>
      <View style={styles.cardCopy}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardDescription}>{description}</Text>
      </View>
    </View>
  );
}

function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.eyebrow}>{eyebrow.toUpperCase()}</Text>
      <Text style={styles.sectionTitle}>{title}</Text>
      {!!description && <Text style={styles.sectionDescription}>{description}</Text>}
    </View>
  );
}

export default function MEETPresentation() {
  const { t } = useTranslation();
  const router = useRouter();

  const safetyItems = [
    t('presentation.safety1', 'Présentez clairement votre objectif et vos intentions.'),
    t('presentation.safety2', 'Échangez avec respect : aucune personne ne vous doit une relation, une réponse ou une aide.'),
    t('presentation.safety3', 'Prenez le temps de connaître votre interlocuteur et vérifiez les informations importantes.'),
    t('presentation.safety4', 'Ne partagez jamais vos mots de passe, codes de vérification ou informations bancaires.'),
    t('presentation.safety5', 'Méfiez-vous des demandes d’argent urgentes, des promesses irréalistes et des investissements non vérifiés.'),
    t('presentation.safety6', 'Refusez toute pression, menace, exploitation sexuelle ou tentative de traite des êtres humains.'),
    t('presentation.safety7', 'Ne transmettez pas de photos intimes sous la pression et protégez vos informations personnelles.'),
    t('presentation.safety8', 'En cas de comportement suspect, interrompez l’échange et utilisez les moyens de signalement et de blocage disponibles.'),
    t('presentation.safety9', 'Pour une première rencontre physique, privilégiez un lieu public et informez une personne de confiance.'),
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.replace('/profile')}
          style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
          accessibilityRole="button"
          accessibilityLabel={t('presentation.backToProfileA11y', 'Retour au profil')}
          hitSlop={8}
        >
          <Text style={styles.backArrow}>‹</Text>
          <Text style={styles.backText}>{t('presentation.backText', 'Profil')}</Text>
        </Pressable>
        <View style={styles.headerBrand}>
          <Image source={PLATFORM_IMAGE} style={styles.headerLogo} />
          <Text style={styles.headerName}>MEET</Text>
        </View>
      </View>

      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Image source={PLATFORM_IMAGE} style={styles.heroLogo} accessibilityLabel="Logo MEET" />
          <Text style={styles.brand}>MEET</Text>
          <Text style={styles.tagline}>
            {t('presentation.tagline', 'Là où les objectifs se rencontrent.')}
          </Text>
          <Text style={styles.heroText}>
            {t(
              'presentation.heroText',
              'Une plateforme pour rapprocher les personnes, faire circuler les idées et permettre à chacun de trouver des relations qui ont du sens.'
            )}
          </Text>
          <View style={styles.categoryRow}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{t('presentation.catBusiness', '💼  Affaires')}</Text>
            </View>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{t('presentation.catLove', '♥  Amour')}</Text>
            </View>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{t('presentation.catFriendship', '♧  Amitié')}</Text>
            </View>
          </View>
        </View>

        <View style={styles.imageCrop}>
          <Image
            source={PLATFORM_IMAGE}
            style={styles.croppedImage}
            resizeMode="stretch"
            accessibilityLabel={t(
              'presentation.imageA11y',
              'MEET, là où les objectifs se rencontrent : affaires, amour, amitié'
            )}
          />
        </View>

        <View style={styles.introPanel}>
          <Text style={styles.introQuote}>
            {t(
              'presentation.introQuote',
              "« Ce que tu recherches, quelqu'un d'autre peut peut-être l'apporter. Et ce que tu peux offrir, quelqu'un quelque part en a peut-être besoin. »"
            )}
          </Text>
          <Text style={styles.introNote}>
            {t(
              'presentation.introNote',
              'Il suffit parfois que deux personnes se découvrent et commencent à échanger.'
            )}
          </Text>
        </View>

        <SectionTitle
          eyebrow={t('presentation.purposeEyebrow', "Notre raison d'être")}
          title={t('presentation.purposeTitle', 'Rendre les rencontres utiles et humaines')}
          description={t(
            'presentation.purposeDesc',
            "MEET part d'une idée simple : derrière chaque profil, il y a une personne, une histoire, un besoin, une expérience ou un projet."
          )}
        />
        <View style={styles.cardsGroup}>
          <InfoCard
            symbol="🤝"
            title={t('presentation.purposeCard1Title', 'Créer des liens qui ont du sens')}
            tint={COLORS.blueSoft}
            description={t(
              'presentation.purposeCard1Desc',
              "Faire connaissance autour d'une intention clairement exprimée, plutôt que de laisser les possibilités de rencontre au hasard."
            )}
          />
          <InfoCard
            symbol="💬"
            title={t('presentation.purposeCard2Title', 'Faire de la communication un premier pas')}
            tint={COLORS.purpleSoft}
            description={t(
              'presentation.purposeCard2Desc',
              'Une discussion respectueuse peut aider à clarifier un besoin, partager une idée, trouver un conseil ou découvrir une possibilité.'
            )}
          />
          <InfoCard
            symbol="🌍"
            title={t('presentation.purposeCard3Title', 'Rapprocher des personnes éloignées')}
            tint={COLORS.greenSoft}
            description={t(
              'presentation.purposeCard3Desc',
              "La distance, le pays ou le milieu social ne devraient pas empêcher deux personnes de découvrir ce qu'elles peuvent construire ensemble."
            )}
          />
        </View>

        <SectionTitle
          eyebrow={t('presentation.worldsEyebrow', 'Trois univers, une même humanité')}
          title={t('presentation.worldsTitle', 'Des objectifs différents, des relations précieuses')}
        />
        <View style={styles.cardsGroup}>
          <InfoCard
            symbol="💼"
            title={t('presentation.worldsCard1Title', 'Affaires et projets')}
            tint={COLORS.blueSoft}
            description={t(
              'presentation.worldsCard1Desc',
              'Trouver un associé, un investisseur, un client, un fournisseur, un mentor ou une personne ayant les compétences nécessaires pour faire avancer un projet.'
            )}
          />
          <InfoCard
            symbol="💜"
            title={t('presentation.worldsCard2Title', 'Amour et relations sincères')}
            tint={COLORS.pinkSoft}
            description={t(
              'presentation.worldsCard2Desc',
              'Rencontrer une personne qui recherche également une relation fondée sur le respect, la confiance, la sincérité et des intentions compatibles.'
            )}
          />
          <InfoCard
            symbol="🫂"
            title={t('presentation.worldsCard3Title', 'Amitié et partage')}
            tint={COLORS.greenSoft}
            description={t(
              'presentation.worldsCard3Desc',
              "Créer de nouvelles amitiés, sortir de l'isolement, échanger des expériences et trouver des personnes avec qui partager des moments positifs."
            )}
          />
        </View>

        <SectionTitle
          eyebrow={t('presentation.helpEyebrow', "L'entraide au quotidien")}
          title={t('presentation.helpTitle', 'Chacun peut avoir quelque chose à apporter')}
          description={t(
            'presentation.helpDesc',
            "Aider ne signifie pas nécessairement donner de l'argent. Une contribution peut prendre plusieurs formes."
          )}
        />
        <View style={styles.cardsGroup}>
          <InfoCard
            symbol="🧠"
            title={t('presentation.helpCard1Title', 'Partager ses connaissances')}
            tint={COLORS.amberSoft}
            description={t(
              'presentation.helpCard1Desc',
              "Expliquer, conseiller, transmettre un savoir-faire ou accompagner quelqu'un qui débute."
            )}
          />
          <InfoCard
            symbol="🛠️"
            title={t('presentation.helpCard2Title', 'Offrir ses compétences')}
            tint={COLORS.blueSoft}
            description={t(
              'presentation.helpCard2Desc',
              "Aider à résoudre un problème, réaliser une tâche, améliorer un projet ou mettre son expérience au service d'une autre personne."
            )}
          />
          <InfoCard
            symbol="🌱"
            title={t('presentation.helpCard3Title', 'Encourager une personne à avancer')}
            tint={COLORS.greenSoft}
            description={t(
              'presentation.helpCard3Desc',
              'Écouter sans juger, orienter vers une ressource utile, encourager une initiative ou redonner confiance.'
            )}
          />
          <InfoCard
            symbol="❤️"
            title={t('presentation.helpCard4Title', 'Soutenir les personnes en difficulté')}
            tint={COLORS.pinkSoft}
            description={t(
              'presentation.helpCard4Desc',
              'Les personnes qui disposent de moyens peuvent, selon leurs possibilités, soutenir des initiatives sérieuses et des personnes dans le besoin, avec discernement et respect.'
            )}
          />
        </View>

        <View style={styles.messagePanel}>
          <Text style={styles.messageEyebrow}>{t('presentation.philosophyEyebrow', 'UNE PHILOSOPHIE')}</Text>
          <Text style={styles.messageTitle}>
            {t('presentation.philosophyTitle', "L'amour du prochain commence aussi par nos actes.")}
          </Text>
          <Text style={styles.messageBody}>
            {t(
              'presentation.philosophyBody1',
              "Respecter la dignité de chacun. Ne pas souhaiter le mal à autrui. Ne pas profiter de la vulnérabilité d'une personne. Donner quand on le peut, recevoir avec reconnaissance et contribuer positivement à la vie des autres."
            )}
          </Text>
          <Text style={styles.messageBody}>
            {t(
              'presentation.philosophyBody2',
              "La richesse ne se mesure pas seulement à ce que l'on possède, mais aussi à la manière dont on choisit d'utiliser ses possibilités pour faire du bien autour de soi."
            )}
          </Text>
        </View>

        <SectionTitle
          eyebrow={t('presentation.safetyEyebrow', 'Conseils pour une communauté saine')}
          title={t('presentation.safetySectionTitle', 'La confiance se construit avec des actes')}
          description={t(
            'presentation.safetySectionDesc',
            'Une rencontre positive commence par le respect des limites, la transparence et la prudence.'
          )}
        />
        <View style={styles.safetyPanel}>
          <Text style={styles.safetyTitle}>
            {t('presentation.safetyTitle', 'Les bons réflexes sur MEET')}
          </Text>
          {safetyItems.map((item, index) => (
            <View key={index} style={styles.safetyItem}>
              <Text style={styles.safetyCheck}>✓</Text>
              <Text style={styles.safetyText}>{item}</Text>
            </View>
          ))}
        </View>

        <View style={styles.closingPanel}>
          <Text style={styles.closingTitle}>
            {t('presentation.closingTitle', 'Une rencontre peut ouvrir une nouvelle possibilité.')}
          </Text>
          <Text style={styles.closingText}>
            {t(
              'presentation.closingText',
              "Un échange peut devenir une amitié. Une idée peut devenir un projet. Un conseil peut aider quelqu'un à prendre une bonne décision. Un geste de solidarité peut alléger une difficulté. Et deux personnes qui ne se connaissaient pas peuvent parfois accomplir ensemble ce qu'elles n'auraient pas pu réaliser seules."
            )}
          </Text>
          <Text style={styles.closingBrand}>
            {t('presentation.closingBrand', 'MEET — Affaires • Amour • Amitié')}
          </Text>
        </View>

        <Text style={styles.footer}>
          {t(
            'presentation.footer',
            "Construisons des relations fondées sur le respect, la confiance et l'entraide."
          )}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: 14,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  backButtonPressed: { backgroundColor: COLORS.purpleSoft },
  backArrow: { color: COLORS.purple, fontSize: 28, lineHeight: 30, marginRight: 8 },
  backText: { color: COLORS.navy, fontSize: 15, fontWeight: '800' },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerLogo: { width: 32, height: 32, borderRadius: 16 },
  headerName: { color: COLORS.navy, fontSize: 16, fontWeight: '900', letterSpacing: 1.5 },
  heroLogo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: '#C9B5FF',
    marginBottom: 10,
  },
  imageCrop: {
    width: '100%',
    aspectRatio: 827 / 747,
    overflow: 'hidden',
    marginTop: 14,
    borderRadius: 18,
    backgroundColor: COLORS.white,
  },
  croppedImage: {
    position: 'absolute',
    width: '119.47%',
    height: '132.26%',
    left: '-9.67%',
    top: '-14.59%',
  },
  screen: { flex: 1 },
  content: { padding: 18, paddingTop: 6, paddingBottom: 36 },
  hero: {
    backgroundColor: COLORS.navy,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 24,
    alignItems: 'center',
    overflow: 'hidden',
  },
  brand: { color: COLORS.white, fontSize: 36, fontWeight: '900', letterSpacing: 3 },
  tagline: { color: '#C9B5FF', fontSize: 14, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  heroText: { color: '#E1E6F5', fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 18 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 20 },
  categoryPill: { backgroundColor: '#243054', borderRadius: 30, paddingVertical: 8, paddingHorizontal: 12 },
  categoryText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  introPanel: {
    backgroundColor: COLORS.purpleSoft,
    borderRadius: 20,
    padding: 20,
    marginTop: 18,
    borderWidth: 1,
    borderColor: '#E4D8FF',
  },
  introQuote: { color: '#38206D', fontSize: 17, lineHeight: 26, fontWeight: '800' },
  introNote: { color: '#65528C', fontSize: 13, lineHeight: 20, marginTop: 10 },
  sectionHeading: { marginTop: 30, marginBottom: 14 },
  eyebrow: { color: COLORS.purple, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 7 },
  sectionTitle: { color: COLORS.navy, fontSize: 23, lineHeight: 29, fontWeight: '900' },
  sectionDescription: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  cardsGroup: { gap: 10 },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  symbolBox: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  symbol: { fontSize: 22 },
  cardCopy: { flex: 1 },
  cardTitle: { color: COLORS.navy, fontSize: 15, lineHeight: 20, fontWeight: '800', marginBottom: 5 },
  cardDescription: { color: COLORS.muted, fontSize: 13, lineHeight: 20 },
  messagePanel: { backgroundColor: '#171044', borderRadius: 22, padding: 21, marginTop: 28 },
  messageEyebrow: { color: '#C9B5FF', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 10 },
  messageTitle: { color: COLORS.white, fontSize: 22, lineHeight: 29, fontWeight: '900', marginBottom: 12 },
  messageBody: { color: '#E4DFF5', fontSize: 14, lineHeight: 22, marginTop: 7 },
  safetyPanel: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  safetyTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '900', marginBottom: 12 },
  safetyItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 11 },
  safetyCheck: { color: '#16845A', fontSize: 16, fontWeight: '900', width: 24, lineHeight: 21 },
  safetyText: { flex: 1, color: COLORS.text, fontSize: 13, lineHeight: 20 },
  closingPanel: {
    backgroundColor: COLORS.blueSoft,
    borderRadius: 22,
    padding: 20,
    marginTop: 24,
    borderWidth: 1,
    borderColor: '#D9E6FF',
  },
  closingTitle: { color: COLORS.navy, fontSize: 21, lineHeight: 28, fontWeight: '900' },
  closingText: { color: '#485675', fontSize: 14, lineHeight: 22, marginTop: 11 },
  closingBrand: { color: COLORS.purple, fontSize: 13, fontWeight: '900', marginTop: 17 },
  footer: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 22,
    paddingHorizontal: 12,
  },
});
