import React from 'react';
import {
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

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

function SectionTitle({ eyebrow, title, description }: {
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
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

      <View style={styles.navigationHeader}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.replace('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Retour au profil"
          android_ripple={{ color: '#E8E0FF', borderless: false }}
        >
          <Text style={styles.backArrow}>‹</Text>
          <Text style={styles.backButtonText}>Retour au profil</Text>
        </Pressable>
        <View style={styles.headerBrand}>
          <Text style={styles.headerBrandText}>MEET</Text>
          <Text style={styles.headerBrandCaption}>NOTRE VISION</Text>
        </View>
      </View>

      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.logoMark}>
            <Text style={styles.logoMarkText}>M</Text>
          </View>
          <Text style={styles.brand}>MEET</Text>
          <Text style={styles.tagline}>Là où les objectifs se rencontrent.</Text>
          <Text style={styles.heroText}>
            Une plateforme pour rapprocher les personnes, faire circuler les idées et
            permettre à chacun de trouver des relations qui ont du sens.
          </Text>
          <View style={styles.categoryRow}>
            <View style={styles.categoryPill}><Text style={styles.categoryText}>💼  Affaires</Text></View>
            <View style={styles.categoryPill}><Text style={styles.categoryText}>♥  Amour</Text></View>
            <View style={styles.categoryPill}><Text style={styles.categoryText}>♧  Amitié</Text></View>
          </View>
        </View>

        <View style={styles.platformPreview}>
          <View style={styles.platformPreviewHeader}>
            <View style={styles.previewIcon}>
              <Text style={styles.previewIconText}>◎</Text>
            </View>
            <View style={styles.platformPreviewCopy}>
              <Text style={styles.platformPreviewEyebrow}>DÉCOUVREZ MEET</Text>
              <Text style={styles.platformPreviewTitle}>Une communauté d'objectifs</Text>
              <Text style={styles.platformPreviewDescription}>Un aperçu de l'expérience et des profils publiés sur la plateforme.</Text>
            </View>
          </View>
          <View style={styles.platformImageFrame}>
            <Image
              source={require('./image.png')}
              style={styles.platformImage}
              resizeMode="contain"
              accessibilityLabel="Capture d'écran de la plateforme MEET présentant des profils classés par objectifs"
            />
          </View>
          <Text style={styles.platformImageCaption}>
            Des personnes différentes, des objectifs qui peuvent se compléter.
          </Text>
        </View>

        <View style={styles.introPanel}>
          <Text style={styles.introQuote}>« Ce que tu recherches, quelqu'un d'autre peut peut-être l'apporter. Et ce que tu peux offrir, quelqu'un quelque part en a peut-être besoin. »</Text>
          <Text style={styles.introNote}>Il suffit parfois que deux personnes se découvrent et commencent à échanger.</Text>
        </View>

        <SectionTitle
          eyebrow="Notre raison d'être"
          title="Rendre les rencontres utiles et humaines"
          description="MEET part d'une idée simple : derrière chaque profil, il y a une personne, une histoire, un besoin, une expérience ou un projet."
        />
        <View style={styles.cardsGroup}>
          <InfoCard symbol="🤝" title="Créer des liens qui ont du sens" tint={COLORS.blueSoft}
            description="Faire connaissance autour d'une intention clairement exprimée, plutôt que de laisser les possibilités de rencontre au hasard." />
          <InfoCard symbol="💬" title="Faire de la communication un premier pas" tint={COLORS.purpleSoft}
            description="Une discussion respectueuse peut aider à clarifier un besoin, partager une idée, trouver un conseil ou découvrir une possibilité." />
          <InfoCard symbol="🌍" title="Rapprocher des personnes éloignées" tint={COLORS.greenSoft}
            description="La distance, le pays ou le milieu social ne devraient pas empêcher deux personnes de découvrir ce qu'elles peuvent construire ensemble." />
        </View>

        <SectionTitle
          eyebrow="Trois univers, une même humanité"
          title="Des objectifs différents, des relations précieuses"
        />
        <View style={styles.cardsGroup}>
          <InfoCard symbol="💼" title="Affaires et projets" tint={COLORS.blueSoft}
            description="Trouver un associé, un investisseur, un client, un fournisseur, un mentor ou une personne ayant les compétences nécessaires pour faire avancer un projet." />
          <InfoCard symbol="💜" title="Amour et relations sincères" tint={COLORS.pinkSoft}
            description="Rencontrer une personne qui recherche également une relation fondée sur le respect, la confiance, la sincérité et des intentions compatibles." />
          <InfoCard symbol="🫂" title="Amitié et partage" tint={COLORS.greenSoft}
            description="Créer de nouvelles amitiés, sortir de l'isolement, échanger des expériences et trouver des personnes avec qui partager des moments positifs." />
        </View>

        <SectionTitle
          eyebrow="L'entraide au quotidien"
          title="Chacun peut avoir quelque chose à apporter"
          description="Aider ne signifie pas nécessairement donner de l'argent. Une contribution peut prendre plusieurs formes."
        />
        <View style={styles.cardsGroup}>
          <InfoCard symbol="🧠" title="Partager ses connaissances" tint={COLORS.amberSoft}
            description="Expliquer, conseiller, transmettre un savoir-faire ou accompagner quelqu'un qui débute." />
          <InfoCard symbol="🛠️" title="Offrir ses compétences" tint={COLORS.blueSoft}
            description="Aider à résoudre un problème, réaliser une tâche, améliorer un projet ou mettre son expérience au service d'une autre personne." />
          <InfoCard symbol="🌱" title="Encourager une personne à avancer" tint={COLORS.greenSoft}
            description="Écouter sans juger, orienter vers une ressource utile, encourager une initiative ou redonner confiance." />
          <InfoCard symbol="❤️" title="Soutenir les personnes en difficulté" tint={COLORS.pinkSoft}
            description="Les personnes qui disposent de moyens peuvent, selon leurs possibilités, soutenir des initiatives sérieuses et des personnes dans le besoin, avec discernement et respect." />
        </View>

        <View style={styles.messagePanel}>
          <Text style={styles.messageEyebrow}>UNE PHILOSOPHIE</Text>
          <Text style={styles.messageTitle}>L'amour du prochain commence aussi par nos actes.</Text>
          <Text style={styles.messageBody}>
            Respecter la dignité de chacun. Ne pas souhaiter le mal à autrui. Ne pas profiter
            de la vulnérabilité d'une personne. Donner quand on le peut, recevoir avec
            reconnaissance et contribuer positivement à la vie des autres.
          </Text>
          <Text style={styles.messageBody}>
            La richesse ne se mesure pas seulement à ce que l'on possède, mais aussi à la
            manière dont on choisit d'utiliser ses possibilités pour faire du bien autour de soi.
          </Text>
        </View>

        <SectionTitle
          eyebrow="Conseils pour une communauté saine"
          title="La confiance se construit avec des actes"
          description="Une rencontre positive commence par le respect des limites, la transparence et la prudence."
        />
        <View style={styles.safetyPanel}>
          <Text style={styles.safetyTitle}>Les bons réflexes sur MEET</Text>
          {[
            'Présentez clairement votre objectif et vos intentions.',
            'Échangez avec respect : aucune personne ne vous doit une relation, une réponse ou une aide.',
            'Prenez le temps de connaître votre interlocuteur et vérifiez les informations importantes.',
            'Ne partagez jamais vos mots de passe, codes de vérification ou informations bancaires.',
            'Méfiez-vous des demandes d’argent urgentes, des promesses irréalistes et des investissements non vérifiés.',
            'Refusez toute pression, menace, exploitation sexuelle ou tentative de traite des êtres humains.',
            'Ne transmettez pas de photos intimes sous la pression et protégez vos informations personnelles.',
            'En cas de comportement suspect, interrompez l’échange et utilisez les moyens de signalement et de blocage disponibles.' ,
            'Pour une première rencontre physique, privilégiez un lieu public et informez une personne de confiance.' ,
          ].map((item, index) => (
            <View key={index} style={styles.safetyItem}>
              <Text style={styles.safetyCheck}>✓</Text>
              <Text style={styles.safetyText}>{item}</Text>
            </View>
          ))}
        </View>

        <View style={styles.closingPanel}>
          <Text style={styles.closingTitle}>Une rencontre peut ouvrir une nouvelle possibilité.</Text>
          <Text style={styles.closingText}>
            Un échange peut devenir une amitié. Une idée peut devenir un projet. Un conseil
            peut aider quelqu'un à prendre une bonne décision. Un geste de solidarité peut
            alléger une difficulté. Et deux personnes qui ne se connaissaient pas peuvent
            parfois accomplir ensemble ce qu'elles n'auraient pas pu réaliser seules.
          </Text>
          <Text style={styles.closingBrand}>MEET — Affaires • Amour • Amitié</Text>
        </View>

        <Text style={styles.footer}>Construisons des relations fondées sur le respect, la confiance et l'entraide.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  navigationHeader: {
    minHeight: 64,
    paddingHorizontal: 18,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    minHeight: 42,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.purpleSoft,
    borderRadius: 14,
    overflow: 'hidden',
  },
  backArrow: { color: COLORS.purple, fontSize: 29, lineHeight: 31, fontWeight: '700', marginRight: 7, marginTop: -2 },
  backButtonText: { color: COLORS.navy, fontSize: 13, fontWeight: '800' },
  headerBrand: { alignItems: 'flex-end' },
  headerBrandText: { color: COLORS.navy, fontSize: 17, fontWeight: '900', letterSpacing: 1.5 },
  headerBrandCaption: { color: COLORS.purple, fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginTop: 2 },
  screen: { flex: 1 },
  content: { padding: 18, paddingBottom: 36 },
  hero: {
    backgroundColor: COLORS.navy,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 24,
    alignItems: 'center',
    overflow: 'hidden',
  },
  logoMark: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: COLORS.purple,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoMarkText: { color: COLORS.white, fontSize: 34, fontWeight: '900' },
  brand: { color: COLORS.white, fontSize: 36, fontWeight: '900', letterSpacing: 3 },
  tagline: { color: '#C9B5FF', fontSize: 14, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  heroText: { color: '#E1E6F5', fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 18 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 20 },
  categoryPill: { backgroundColor: '#243054', borderRadius: 30, paddingVertical: 8, paddingHorizontal: 12 },
  categoryText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  platformPreview: {
    backgroundColor: COLORS.white,
    borderRadius: 23,
    padding: 14,
    marginTop: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#172447',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 3,
  },
  platformPreviewHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 13 },
  previewIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.purpleSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  previewIconText: { color: COLORS.purple, fontSize: 30, fontWeight: '700', lineHeight: 34 },
  platformPreviewCopy: { flex: 1 },
  platformPreviewEyebrow: { color: COLORS.purple, fontSize: 9, fontWeight: '900', letterSpacing: 1.4, marginBottom: 3 },
  platformPreviewTitle: { color: COLORS.navy, fontSize: 16, lineHeight: 21, fontWeight: '900' },
  platformPreviewDescription: { color: COLORS.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  platformImageFrame: { backgroundColor: '#080E27', borderRadius: 17, padding: 5, overflow: 'hidden' },
  platformImage: { width: '100%', aspectRatio: 674 / 1364, borderRadius: 12 },
  platformImageCaption: { color: COLORS.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 11, paddingHorizontal: 7 },
  introPanel: { backgroundColor: COLORS.purpleSoft, borderRadius: 20, padding: 20, marginTop: 18, borderWidth: 1, borderColor: '#E4D8FF' },
  introQuote: { color: '#38206D', fontSize: 17, lineHeight: 26, fontWeight: '800' },
  introNote: { color: '#65528C', fontSize: 13, lineHeight: 20, marginTop: 10 },
  sectionHeading: { marginTop: 30, marginBottom: 14 },
  eyebrow: { color: COLORS.purple, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 7 },
  sectionTitle: { color: COLORS.navy, fontSize: 23, lineHeight: 29, fontWeight: '900' },
  sectionDescription: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  cardsGroup: { gap: 10 },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: COLORS.white, borderRadius: 18, padding: 15, borderWidth: 1, borderColor: COLORS.border },
  symbolBox: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  symbol: { fontSize: 22 },
  cardCopy: { flex: 1 },
  cardTitle: { color: COLORS.navy, fontSize: 15, lineHeight: 20, fontWeight: '800', marginBottom: 5 },
  cardDescription: { color: COLORS.muted, fontSize: 13, lineHeight: 20 },
  messagePanel: { backgroundColor: '#171044', borderRadius: 22, padding: 21, marginTop: 28 },
  messageEyebrow: { color: '#C9B5FF', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 10 },
  messageTitle: { color: COLORS.white, fontSize: 22, lineHeight: 29, fontWeight: '900', marginBottom: 12 },
  messageBody: { color: '#E4DFF5', fontSize: 14, lineHeight: 22, marginTop: 7 },
  safetyPanel: { backgroundColor: COLORS.white, borderRadius: 20, padding: 17, borderWidth: 1, borderColor: COLORS.border },
  safetyTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '900', marginBottom: 12 },
  safetyItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 11 },
  safetyCheck: { color: '#16845A', fontSize: 16, fontWeight: '900', width: 24, lineHeight: 21 },
  safetyText: { flex: 1, color: COLORS.text, fontSize: 13, lineHeight: 20 },
  closingPanel: { backgroundColor: COLORS.blueSoft, borderRadius: 22, padding: 20, marginTop: 24, borderWidth: 1, borderColor: '#D9E6FF' },
  closingTitle: { color: COLORS.navy, fontSize: 21, lineHeight: 28, fontWeight: '900' },
  closingText: { color: '#485675', fontSize: 14, lineHeight: 22, marginTop: 11 },
  closingBrand: { color: COLORS.purple, fontSize: 13, fontWeight: '900', marginTop: 17 },
  footer: { color: COLORS.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 22, paddingHorizontal: 12 },
});
