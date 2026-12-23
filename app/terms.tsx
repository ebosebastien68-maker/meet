// app/terms.tsx : règles, conditions et confidentialité de MEET
import React, { useRef } from 'react';
import { Linking, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

const CONTACT_URL = 'https://contact-me-buisness.world/meet';

// Chaque section : [titre, paragraphes]
const DEFAULT_SECTIONS: [string, string[]][] = [
  ['1. Objet et acceptation', [
    'MEET, « Là où les objectifs se rencontrent », met en relation des personnes autour de trois objectifs : les affaires, l’amour et l’amitié.',
    'Ce document réunit les conditions d’utilisation, les règles de la communauté et la politique de confidentialité. Il s’applique aux visiteurs comme aux membres, sur le site, l’application installée et tout service lié.',
    'En créant un compte et en cochant la case d’acceptation, vous reconnaissez avoir lu, compris et accepté ces règles. Si vous refusez l’une d’elles, n’utilisez pas MEET.',
  ]],
  ['2. Conditions d’inscription', [
    '• Avoir au moins 18 ans et la capacité de vous engager.\n• Ne pas avoir été banni de MEET.\n• Fournir un nom, une adresse e-mail et des informations exactes, puis les tenir à jour.\n• Utiliser un seul compte personnel.\n• Confirmer votre adresse e-mail.',
    'Il est interdit de créer un compte au nom d’une autre personne, de vendre, prêter ou céder son compte, ou d’en créer un nouveau pour contourner une sanction.',
  ]],
  ['3. Sécurité de votre compte', [
    'Vous êtes responsable de votre mot de passe et de l’activité de votre compte. Choisissez un mot de passe unique et ne le communiquez à personne.',
    'Déconnectez-vous des appareils partagés. Si vous soupçonnez un accès non autorisé, changez votre mot de passe et prévenez-nous immédiatement.',
    'MEET ne vous demandera jamais votre mot de passe ou un code de vérification par message privé.',
  ]],
  ['4. Comptes publics et privés', [
    'Le compte public est visible par les autres, y compris par des visiteurs non connectés. Il peut montrer votre nom, votre photo, votre objectif et sa description.',
    'Le compte privé ne figure pas dans la liste des profils publics. Les personnes que vous contactez voient néanmoins les informations nécessaires à l’échange.',
    'Ne publiez dans votre profil ni adresse personnelle, ni numéro de pièce d’identité, ni information bancaire ou de santé.',
  ]],
  ['5. Vos contenus', [
    'Vous restez propriétaire de vos textes, photos et annonces. Vous autorisez MEET à les héberger, les reproduire et les afficher, gratuitement et uniquement pour faire fonctionner le service.',
    'Vous garantissez avoir le droit de publier ce contenu et l’accord des personnes reconnaissables sur vos images. Vous êtes seul responsable de vos publications.',
    'MEET peut masquer ou retirer un contenu contraire à ces règles ou à la loi.',
  ]],
  ['6. Respect des personnes', [
    'Chacun a droit au respect, quels que soient son origine, son pays, sa religion, son sexe, son handicap ou sa situation sociale.',
    '• Aucune personne ne vous doit une réponse, une relation, de l’argent ou une aide.\n• Un refus ou un silence doit être respecté : n’insistez pas.\n• Les insultes, humiliations, menaces, le chantage et le harcèlement sont interdits.\n• Les appels à la haine, à la violence ou à la discrimination sont interdits.\n• Il est interdit de publier les informations privées ou les conversations d’autrui sans droit.',
  ]],
  ['7. Contenus et comportements interdits', [
    '• Tout contenu impliquant l’exploitation ou la sexualisation d’un mineur.\n• Prostitution, sollicitation sexuelle payante, exploitation sexuelle ou traite des êtres humains.\n• Nudité, pornographie et diffusion d’images intimes sans consentement.\n• Terrorisme, apologie de la violence et incitation à se faire du mal.\n• Vente de drogues, d’armes, de faux documents, d’organes ou de biens volés.\n• Contrefaçon et violation des droits d’auteur ou des marques.\n• Fausses informations destinées à tromper ou à nuire.\n• Toute activité contraire à la loi.',
  ]],
  ['8. Règles pour les affaires', [
    'Présentez honnêtement votre projet, votre rôle, vos compétences et ce que vous recherchez.',
    '• Pas de système pyramidal, de rendement garanti ou d’investissement trompeur.\n• Pas de fausse offre d’emploi, ni de frais exigés pour obtenir un poste ou un prêt.\n• Pas de démarchage massif.\n• Vérifiez l’identité, les documents et la légalité d’un projet avant tout engagement.',
    'Les accords conclus entre membres les engagent seuls. MEET n’est ni partie au contrat, ni garant, ni intermédiaire financier.',
  ]],
  ['9. Règles pour l’amour et l’amitié', [
    'Annoncez clairement vos intentions et ne mentez ni sur votre âge, ni sur votre identité, ni sur votre situation lorsque cela trompe l’autre.',
    '• Le consentement est indispensable et peut être retiré à tout moment.\n• N’envoyez aucune image ou proposition sexuelle non désirée.\n• La manipulation sentimentale pour obtenir de l’argent est strictement interdite.\n• La jalousie ou la rupture ne justifient jamais menaces, surveillance ou vengeance.',
  ]],
  ['10. Messages et annonces', [
    'La messagerie sert à des échanges personnels et respectueux. Le spam, les chaînes, les liens malveillants et les messages identiques envoyés en masse sont interdits.',
    'Les annonces doivent être exactes, légales et non trompeuses. Toute publicité doit être identifiable comme telle.',
    'Des messages ou contenus signalés peuvent être examinés pour traiter un abus, dans les limites prévues par la loi.',
  ]],
  ['11. Utilisation de l’API : interdiction stricte', [
    'L’utilisation de l’API de MEET en dehors de la plateforme est totalement interdite. Seuls le site et les applications officiels de MEET peuvent l’appeler.',
    '• Aucun appel direct par script, robot, logiciel ou application tierce.\n• Aucune extraction automatisée de profils, photos, annonces ou messages.\n• Aucune copie, revente ou réutilisation des données obtenues.\n• Aucune décompilation ou analyse visant à contourner la sécurité, sauf droit prévu par la loi.\n• Aucune utilisation du jeton de connexion d’autrui, ni partage du vôtre.\n• Aucune attaque, surcharge, recherche de faille non autorisée ou contournement des limites.',
    'Toute violation peut entraîner le blocage immédiat de l’accès, la suppression du compte et des poursuites. Une faille découverte par hasard doit nous être signalée sans être exploitée ni divulguée.',
  ]],
  ['12. Prévention des arnaques', [
    '• Méfiez-vous des urgences, des promesses trop belles et des demandes de secret.\n• N’envoyez pas d’argent, de cartes cadeaux ou de cryptomonnaies à une personne rencontrée en ligne.\n• Ne partagez aucun code reçu par SMS ou e-mail.\n• Évitez les liens inconnus.\n• Un badge ou un profil convaincant ne remplace pas vos vérifications.',
  ]],
  ['13. Rencontres physiques', [
    'Choisissez un lieu public, informez un proche, organisez votre propre transport et gardez votre téléphone chargé. Partez dès que vous vous sentez mal à l’aise.',
    'En cas de danger immédiat, contactez d’abord la police ou les services d’urgence de votre pays.',
  ]],
  ['14. Signalement', [
    'Signalez tout abus avec les outils disponibles ou par le lien de contact ci-dessous. Indiquez le profil concerné, les faits, la date et, si possible, des captures. Pour un contenu impliquant un mineur, ne le copiez pas et ne le transférez pas : indiquez seulement où il se trouve et prévenez les autorités.',
    'Les signalements volontairement mensongers sont interdits.',
  ]],
  ['15. Sanctions et recours', [
    'Selon la gravité et la répétition : avertissement, retrait de contenu, limitation, suspension ou suppression définitive. Les cas graves peuvent être sanctionnés sans préavis et transmis aux autorités compétentes.',
    'Si vous pensez qu’une décision est une erreur, écrivez-nous en expliquant votre situation afin qu’elle soit réexaminée.',
  ]],
  ['16. Données que nous traitons', [
    '• Compte : nom, e-mail, mot de passe, langue, type de compte.\n• Profil : photo, objectif, description.\n• Activité : messages, annonces et interactions, profils consultés.\n• Technique : jeton de connexion conservé sur votre appareil et informations nécessaires au fonctionnement et à la sécurité.',
  ]],
  ['17. Utilisation et partage des données', [
    'Les données servent à créer votre compte, afficher les profils, permettre les échanges, éviter de vous reproposer les mêmes profils, assurer la sécurité, envoyer les e-mails du compte et respecter la loi.',
    'Elles sont accessibles aux autres membres selon vos choix, aux prestataires techniques qui font fonctionner MEET et aux autorités lorsque la loi l’exige. Nous ne vendons pas vos données.',
    'Les prestataires peuvent être situés hors de votre pays. Aucune protection informatique n’est absolue.',
  ]],
  ['18. Conservation et droits', [
    'Les données sont conservées tant que le compte est actif, puis supprimées, sauf ce qui doit être gardé pour la loi, la sécurité ou un litige.',
    'Selon la loi applicable, vous pouvez demander l’accès, la correction, la suppression ou la limitation de vos données, vous opposer à un traitement et saisir l’autorité de protection des données.',
  ]],
  ['19. Disponibilité et responsabilité', [
    'MEET peut être interrompu, modifié ou contenir des erreurs. Nous ne garantissons ni une rencontre, ni un résultat commercial, ni l’identité ou les intentions des membres.',
    'Dans la limite permise par la loi, chaque membre répond des dommages causés par ses actes. Rien ici ne supprime les droits que la loi vous accorde.',
  ]],
  ['20. Modifications', [
    'Ces règles peuvent évoluer. La date ci-dessus sera mise à jour et les changements importants vous seront signalés. Si vous les refusez, cessez d’utiliser le service et demandez la suppression de votre compte.',
  ]],
  ['21. Définitions', [
    '« MEET » ou « nous » : la plateforme et son exploitant. « Membre » ou « vous » : toute personne titulaire d’un compte. « Visiteur » : une personne qui consulte sans compte. « Contenu » : textes, photos, annonces et messages. « Annonce » : publication d’un membre destinée à faire connaître une offre, une recherche ou un projet. « Boost » : option payante qui met temporairement un profil davantage en avant.',
  ]],
  ['22. Droit applicable', [
    'MEET est exploité depuis le Bénin. Ces règles sont soumises au droit béninois, notamment la loi n° 2017-20 portant Code du numérique et ses modifications. Le traitement des données personnelles relève de son Livre V, sous le contrôle de l’Autorité de protection des données personnelles (APDP).',
    'En cas de désaccord, écrivez-nous d’abord afin de chercher une solution amiable. À défaut, les juridictions compétentes du Bénin peuvent être saisies, sans priver un consommateur des protections obligatoires de son pays.',
    'Si vous utilisez MEET depuis un autre pays, vous devez aussi respecter les lois qui s’y appliquent.',
  ]],
  ['23. Services payants', [
    'L’inscription et les options payantes sont distinctes. Certaines fonctions sont payantes, notamment les annonces payantes et le boost de profil. Avant tout paiement, le prix, la monnaie, la durée et le contenu de l’offre doivent vous être présentés. Aucun paiement ne doit être prélevé sans votre accord.',
    'N’effectuez un paiement que par les moyens officiellement indiqués sur la plateforme. Un membre qui vous demande de payer sur son numéro pour activer un service MEET tente probablement de vous tromper.',
    'Conservez la référence de votre transaction. Les frais de votre opérateur ou de votre banque peuvent s’ajouter.',
    'Vous devez être autorisé à utiliser le moyen de paiement choisi. Toute fraude entraîne la suspension du service et peut être signalée.',
  ]],
  ['24. Boost de profil', [
    'Le boost augmente la mise en avant d’un profil pendant la durée annoncée. Il ne garantit ni un nombre de vues, ni des réponses, ni une rencontre, ni un contrat.',
    'Il ne vérifie pas votre identité et ne vous autorise pas à enfreindre les règles. Il est personnel et ne peut être ni revendu ni transféré.',
  ]],
  ['25. Annonces des membres', [
    'Tout membre peut publier des annonces, dans le respect des conditions affichées. Une annonce payante reste soumise aux mêmes règles qu’une annonce gratuite : le paiement n’achète aucune tolérance.',
    '• Décrivez précisément l’offre ou la recherche, avec son prix et ses conditions réelles.\n• Utilisez des images dont vous avez les droits.\n• N’annoncez pas un bien ou un service que vous ne pouvez pas fournir.\n• Ne multipliez pas les annonces identiques.\n• Respectez les autorisations exigées pour votre activité.',
    'L’auteur répond seul de son annonce. Sa publication ne signifie pas que MEET la recommande ou l’a vérifiée. Les transactions entre membres se font à leurs risques et sous leur responsabilité.',
  ]],
  ['26. Remboursements et litiges de paiement', [
    'Si un service payé n’a pas été activé, a été débité deux fois ou n’a pas été fourni à cause de MEET, contactez-nous avec la référence, la date et le montant. Après vérification, le service est rétabli ou la somme concernée remboursée.',
    'Un service correctement fourni, ou retiré en raison d’une violation des règles, n’ouvre pas automatiquement droit à un remboursement. Les droits de rétractation et de remboursement prévus par la loi restent applicables.',
  ]],
  ['27. Exemples d’arnaques à reconnaître', [
    '• Amour : après des messages affectueux, la personne invoque une maladie, un voyage ou un colis bloqué et demande de l’argent.\n• Affaires : un investissement promet de doubler votre mise rapidement et sans risque.\n• Emploi : on exige des frais de dossier avant une embauche.\n• Amitié : un nouvel ami demande un prêt urgent ou votre code de confirmation.\n• Faux support : quelqu’un se présente comme MEET et réclame votre mot de passe.\n• Faux paiement : une capture d’écran prétend qu’une somme vous a été envoyée ; vérifiez toujours votre solde réel.',
    'Si vous avez envoyé de l’argent, contactez sans attendre votre opérateur ou votre banque, conservez les preuves, portez plainte et signalez le profil.',
  ]],
  ['28. Chantage et images intimes', [
    'Menacer de diffuser une image, une vidéo ou une conversation intime est interdit. Si cela vous arrive, ne payez pas, n’envoyez rien de plus, conservez les messages de menace et le profil, bloquez la personne si possible et demandez de l’aide à un proche, aux autorités et à nous.',
    'Vous n’êtes pas responsable du chantage dont vous êtes victime.',
  ]],
  ['29. Traitement d’un signalement', [
    '• Vous transmettez les faits et les éléments utiles.\n• Nous examinons le contenu, le contexte et les antécédents connus.\n• Nous pouvons demander des précisions.\n• Une mesure proportionnée peut être prise, immédiatement en cas de risque grave.\n• La personne sanctionnée peut demander un réexamen en apportant ses explications.',
    'Certaines informations sur les autres personnes ne peuvent pas vous être communiquées. MEET n’est pas un service d’urgence et ne garantit pas une réponse immédiate.',
  ]],
  ['30. Photos et vie privée d’autrui', [
    'Publiez une photo récente et non trompeuse. N’utilisez pas celle d’une célébrité ou d’un inconnu pour vous faire passer pour lui. La photo d’un enfant ne doit pas servir à présenter votre profil.',
    'N’enregistrez pas et ne partagez pas les messages, photos ou coordonnées d’un membre sans droit. Les transmettre aux autorités ou à nous pour signaler un abus reste possible, sous réserve des règles protégeant les mineurs.',
  ]],
  ['31. Propriété de MEET', [
    'Le nom, le logo, la présentation et les logiciels de MEET sont protégés. Vous ne pouvez pas les copier, les imiter ou les exploiter sans autorisation écrite. Créer un site ou une application qui se fait passer pour MEET est interdit.',
  ]],
  ['32. Questions fréquentes', [
    'MEET garantit-il que les profils sont sincères ? Non. Restez prudent.',
    'Puis-je utiliser MEET pour mon entreprise ? Oui, avec des annonces honnêtes et sans démarchage abusif.',
    'Un boost garantit-il des résultats ? Non, il augmente seulement la visibilité.',
    'Puis-je extraire des profils avec un programme ? Non, c’est strictement interdit.',
    'Comment demander la suppression de mes données ? Par le lien de contact, depuis une adresse permettant de vérifier votre identité.',
    'Que faire si je suis mineur ? N’utilisez pas MEET. Un compte appartenant à un mineur sera retiré.',
  ]],
  ['33. Exemples dans les affaires', [
    'Autorisé : « Je cherche un associé pour une boutique ; voici mon rôle, le budget prévu et les risques. » Interdit : « Envoyez votre argent aujourd’hui, le bénéfice est garanti. »',
    'Autorisé : proposer une formation en indiquant son contenu, son prix et son formateur. Interdit : inventer un diplôme, un partenaire ou des témoignages.',
    'Avant de signer ou de payer, demandez un document écrit, vérifiez l’existence de l’activité, rencontrez la personne dans un cadre sûr et prenez conseil auprès d’un professionnel. Ne confiez jamais une pièce d’identité sans savoir pourquoi et comment elle sera utilisée.',
  ]],
  ['34. Exemples en amour et en amitié', [
    'Autorisé : « Je cherche une relation sérieuse et je souhaite prendre le temps de faire connaissance. » Interdit : cacher une intention commerciale derrière une déclaration d’amour.',
    'Si une personne dit non, ne répond plus ou demande de cesser, arrêtez. Ne la contactez pas avec un autre compte, ne cherchez pas à joindre ses proches et ne vous rendez pas chez elle.',
    'Un cadeau, une invitation ou une aide ne donne droit à rien en retour : ni relation, ni rencontre, ni photo, ni faveur.',
  ]],
  ['35. Personnes en difficulté et solidarité', [
    'MEET encourage le conseil, le partage de compétences et le soutien. Profiter de la pauvreté, de la maladie, du handicap, de la solitude ou du deuil d’une personne est strictement interdit.',
    'Aucune aide ne doit être échangée contre une faveur sexuelle, un silence ou un travail forcé. Les collectes d’argent trompeuses sont interdites. Avant de donner, vérifiez la situation et l’usage annoncé des fonds. MEET ne garantit pas les demandes d’aide publiées par les membres.',
  ]],
  ['36. En cas de compte piraté', [
    'Changez immédiatement votre mot de passe et celui de votre adresse e-mail. Prévenez vos contacts de ne pas répondre aux demandes suspectes. Écrivez-nous en précisant la date à laquelle vous avez perdu l’accès et les actions que vous ne reconnaissez pas.',
    'Nous pouvons demander des éléments prouvant que le compte vous appartient, et le bloquer le temps de cette vérification. N’envoyez jamais votre mot de passe.',
  ]],
  ['37. Fin d’utilisation', [
    'Vous pouvez cesser d’utiliser MEET à tout moment et demander la suppression de votre compte par le lien de contact. Les messages déjà reçus par d’autres membres peuvent rester visibles chez eux.',
    'La suppression n’efface pas les obligations nées avant elle, comme le paiement d’une somme due ou la responsabilité d’un abus. Si une partie de ces règles est jugée inapplicable, les autres restent valables.',
  ]],
];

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

  const translatedSections = t('terms.sections', { returnObjects: true });
  const sections: [string, string[]][] = Array.isArray(translatedSections) && translatedSections.length > 0
    ? (translatedSections as { title: string; paragraphs: string[] }[]).map((s) => [s.title, s.paragraphs])
    : DEFAULT_SECTIONS;

  return (
    <SafeAreaView style={styles.page}>
      {!onBack && <Stack.Screen options={{ headerShown: false }} />}
      <Text style={styles.back} onPress={goBack}>
        {t('terms.back', '‹ Retour')}
      </Text>
      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title}>
          {t('terms.title', 'Règles, conditions et confidentialité de MEET')}
        </Text>
        <Text style={styles.date}>
          {t('terms.date', 'Version du 23 décembre 2026')}
        </Text>
        <Text style={styles.heading}>
          {t('terms.toc', 'Sommaire')}
        </Text>
        {sections.map(([title], i) => (
          <Text
            key={title}
            style={styles.link}
            onPress={() => scroll.current?.scrollTo({ y: positions.current[i] ?? 0 })}
          >
            {title}
          </Text>
        ))}
        {sections.map(([title, paragraphs], i) => (
          <View key={title} onLayout={(e) => { positions.current[i] = e.nativeEvent.layout.y; }}>
            <Text style={styles.heading}>{title}</Text>
            {paragraphs.map((p) => (
              <Text key={p} style={styles.body}>{p}</Text>
            ))}
          </View>
        ))}
        <Text style={styles.heading}>
          {t('terms.contactHeading', 'Contact et réclamations')}
        </Text>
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
