// app/admin.tsx
import React, { useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../lib/api';

const ADMIN_KEY_STORAGE = '@meet_admin_secret_key';

type AdminTab = 'accounts' | 'profiles' | 'announcements' | 'pending';

interface AdminAccount {
  id: string;
  full_name: string;
  is_verified: boolean;
  language: string;
  account_type: string;
  created_at: string;
}

interface PendingAnnouncement {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  image_urls: string[];
  video_urls: string[];
  link_url: string | null;
  link_title: string | null;
  created_at: string;
}

export default function AdminScreen() {
  const router = useRouter();

  const [adminKey, setAdminKey] = useState<string>('');
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('accounts');

  // Gestion des comptes admin_id (fake_profiles)
  const [newNamesText, setNewNamesText] = useState<string>('');
  const [newLang, setNewLang] = useState<string>('fr');
  const [newVerified, setNewVerified] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [accountsSearch, setAccountsSearch] = useState<string>('');
  const [selectedAdminIds, setSelectedAdminIds] = useState<Record<string, boolean>>({});
  const [bulkCount, setBulkCount] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  // Actions sur les profils
  const [targetProfileId, setTargetProfileId] = useState<string>('');
  const [targetCommentId, setTargetCommentId] = useState<string>('');
  const [starValue, setStarValue] = useState<number>(5);
  const [profileContentsText, setProfileContentsText] = useState<string>('');

  // Actions sur les annonces
  const [targetAnnouncementId, setTargetAnnouncementId] = useState<string>('');
  const [targetAnnCommentId, setTargetAnnCommentId] = useState<string>('');
  const [annContentsText, setAnnContentsText] = useState<string>('');

  // Annonces provisoires (announcements_pending)
  const [pendingList, setPendingList] = useState<PendingAnnouncement[]>([]);
  const [pendingProfileId, setPendingProfileId] = useState<string>('');
  const [pendingTitle, setPendingTitle] = useState<string>('');
  const [pendingContent, setPendingContent] = useState<string>('');
  const [pendingImagesText, setPendingImagesText] = useState<string>('');
  const [pendingVideosText, setPendingVideosText] = useState<string>('');
  const [pendingLinkUrl, setPendingLinkUrl] = useState<string>('');
  const [pendingLinkTitle, setPendingLinkTitle] = useState<string>('');

  const callAdminApi = useCallback(
    async (body: Record<string, any>, keyOverride?: string) => {
      const key = (keyOverride ?? adminKey).trim();
      const res = await fetch(`${API_BASE_URL}/admin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(body),
      });
      const json: any = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, json };
    },
    [adminKey]
  );

  const loadAccounts = useCallback(
    async (keyOverride?: string, searchOverride?: string) => {
      const { ok, json } = await callAdminApi(
        {
          action: 'list_admin_accounts',
          search: (searchOverride ?? accountsSearch).trim(),
          limit: 200,
          offset: 0,
        },
        keyOverride
      );
      if (!ok) throw new Error(json.error || 'Impossible de charger les comptes.');
      setAccounts(json.accounts || []);
    },
    [callAdminApi, accountsSearch]
  );

  const loadPending = useCallback(
    async (keyOverride?: string) => {
      const { ok, json } = await callAdminApi(
        { action: 'list_pending_announcements', limit: 100, offset: 0 },
        keyOverride
      );
      if (!ok) throw new Error(json.error || 'Impossible de charger les annonces provisoires.');
      setPendingList(json.pending_announcements || []);
    },
    [callAdminApi]
  );

  const handleConnect = async () => {
    const key = adminKey.trim();
    if (!key) return;
    setAuthLoading(true);
    try {
      await loadAccounts(key, '');
      await loadPending(key);
      await AsyncStorage.setItem(ADMIN_KEY_STORAGE, key).catch(() => {});
      setAuthenticated(true);
    } catch (err: any) {
      Alert.alert('Accès refusé', err.message || 'Clé administrateur invalide.');
    } finally {
      setAuthLoading(false);
    }
  };

  const getAuthorSelectorPayload = () => {
    const ids = Object.keys(selectedAdminIds).filter((id) => selectedAdminIds[id]);
    if (ids.length > 0) return { admin_ids: ids };
    const n = Number(bulkCount);
    if (Number.isFinite(n) && n > 0) return { count: Math.floor(n) };
    return null;
  };

  const selectedCount = Object.values(selectedAdminIds).filter(Boolean).length;

  const toggleAdminSelection = (id: string) => {
    setSelectedAdminIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectAllVisible = () => {
    const next: Record<string, boolean> = {};
    accounts.forEach((a) => {
      next[a.id] = true;
    });
    setSelectedAdminIds(next);
  };

  const clearSelection = () => setSelectedAdminIds({});

  const handleCreateAccounts = async () => {
    const full_names = newNamesText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (full_names.length === 0) {
      Alert.alert('Info', 'Entrez au moins un nom complet (un par ligne ou séparé par des virgules).');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'create_admin_accounts',
        full_names,
        language: newLang.trim() || 'fr',
        is_verified: newVerified,
      });
      if (!ok) throw new Error(json.error || 'Création impossible.');
      setNewNamesText('');
      await loadAccounts();
      Alert.alert('Succès', `${json.count} compte(s) admin créé(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkStar = async () => {
    const selector = getAuthorSelectorPayload();
    if (!selector) {
      Alert.alert('Info', 'Sélectionnez des comptes ou indiquez un nombre (count).');
      return;
    }
    if (!targetProfileId.trim()) {
      Alert.alert('Info', 'Entrez le profile_id cible.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_star_profile',
        profile_id: targetProfileId.trim(),
        stars: starValue,
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} étoile(s) attribuée(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkCommentProfile = async () => {
    const selector = getAuthorSelectorPayload();
    const contents = profileContentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!selector || !targetProfileId.trim() || contents.length === 0) {
      Alert.alert('Info', 'profile_id, sélection de comptes et au moins un texte requis.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_comment_profile',
        profile_id: targetProfileId.trim(),
        contents,
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} commentaire(s) publié(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkReplyProfile = async () => {
    const selector = getAuthorSelectorPayload();
    const contents = profileContentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!selector || !targetCommentId.trim() || contents.length === 0) {
      Alert.alert('Info', 'comment_id, sélection de comptes et au moins un texte requis.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_reply_profile_comment',
        comment_id: targetCommentId.trim(),
        contents,
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} réponse(s) publiée(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkLikeAnnouncement = async () => {
    const selector = getAuthorSelectorPayload();
    if (!selector || !targetAnnouncementId.trim()) {
      Alert.alert('Info', 'announcement_id et sélection de comptes requis.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_like_announcement',
        announcement_id: targetAnnouncementId.trim(),
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} like(s) ajouté(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkCommentAnnouncement = async () => {
    const selector = getAuthorSelectorPayload();
    const contents = annContentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!selector || !targetAnnouncementId.trim() || contents.length === 0) {
      Alert.alert('Info', 'announcement_id, sélection de comptes et au moins un texte requis.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_comment_announcement',
        announcement_id: targetAnnouncementId.trim(),
        contents,
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} commentaire(s) d’annonce publié(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkReplyAnnouncement = async () => {
    const selector = getAuthorSelectorPayload();
    const contents = annContentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!selector || !targetAnnCommentId.trim() || contents.length === 0) {
      Alert.alert('Info', 'comment_id annonce, sélection de comptes et texte requis.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'bulk_reply_announcement_comment',
        comment_id: targetAnnCommentId.trim(),
        contents,
        ...selector,
      });
      if (!ok) throw new Error(json.error || 'Action impossible.');
      Alert.alert('Succès', `${json.count} réponse(s) d’annonce publiée(s).`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePending = async () => {
    if (!pendingProfileId.trim() || !pendingTitle.trim() || !pendingContent.trim()) {
      Alert.alert('Info', 'profile_id, titre et contenu requis.');
      return;
    }

    const image_urls = pendingImagesText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    const video_urls = pendingVideosText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'create_pending_announcement',
        profile_id: pendingProfileId.trim(),
        title: pendingTitle.trim(),
        content: pendingContent.trim(),
        image_urls,
        video_urls,
        link_url: pendingLinkUrl.trim() || undefined,
        link_title: pendingLinkTitle.trim() || undefined,
      });
      if (!ok) throw new Error(json.error || 'Création impossible.');
      setPendingTitle('');
      setPendingContent('');
      setPendingImagesText('');
      setPendingVideosText('');
      setPendingLinkUrl('');
      setPendingLinkTitle('');
      await loadPending();
      Alert.alert('Succès', 'Annonce ajoutée en attente (max 5 par utilisateur).');
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePending = async (pendingId: string) => {
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'approve_pending_announcement',
        pending_id: pendingId,
      });
      if (!ok) throw new Error(json.error || 'Validation impossible.');
      setPendingList((prev) => prev.filter((item) => item.id !== pendingId));
      Alert.alert('Validée', 'Annonce publiée dans la table announcements.');
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePending = async (pendingId: string) => {
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'delete_pending_announcement',
        pending_id: pendingId,
      });
      if (!ok) throw new Error(json.error || 'Suppression impossible.');
      setPendingList((prev) => prev.filter((item) => item.id !== pendingId));
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!authenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#070E26" />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/')}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Admin MEET</Text>
          <View style={{ width: 38 }} />
        </View>

        <View style={styles.authBox}>
          <Ionicons name="shield-checkmark" size={44} color="#3B82F6" />
          <Text style={styles.authTitle}>Clé administrateur</Text>
          <TextInput
            style={styles.input}
            placeholder="ADMIN_SECRET_KEY"
            placeholderTextColor="#64748B"
            secureTextEntry
            value={adminKey}
            onChangeText={setAdminKey}
            autoCapitalize="none"
          />
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleConnect}
            disabled={authLoading}
          >
            {authLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Entrer</Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/')}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Administration</Text>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            setAuthenticated(false);
            setAdminKey('');
            AsyncStorage.removeItem(ADMIN_KEY_STORAGE).catch(() => {});
          }}
        >
          <Ionicons name="log-out-outline" size={20} color="#FCA5A5" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabsRow}>
        {(
          [
            { key: 'accounts', label: 'Comptes' },
            { key: 'profiles', label: 'Profils' },
            { key: 'announcements', label: 'Annonces' },
            { key: 'pending', label: `Pending (${pendingList.length})` },
          ] as { key: AdminTab; label: string }[]
        ).map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tabBtn, activeTab === t.key && styles.tabBtnActive]}
            onPress={() => setActiveTab(t.key)}
          >
            <Text style={[styles.tabBtnText, activeTab === t.key && styles.tabBtnTextActive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.selectionBar}>
        <Text style={styles.selectionText}>
          Sélectionnés : {selectedCount} {bulkCount ? `| Masse : ${bulkCount}` : ''}
        </Text>
        <TextInput
          style={styles.countInput}
          placeholder="Nb masse"
          placeholderTextColor="#64748B"
          keyboardType="numeric"
          value={bulkCount}
          onChangeText={setBulkCount}
        />
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {activeTab === 'accounts' && (
          <View style={{ gap: 16 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Créer des comptes admin_id</Text>
              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                placeholder="Un nom complet par ligne (ou séparé par des virgules)"
                placeholderTextColor="#64748B"
                multiline
                value={newNamesText}
                onChangeText={setNewNamesText}
              />
              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Langue (fr, en...)"
                  placeholderTextColor="#64748B"
                  value={newLang}
                  onChangeText={setNewLang}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={[styles.toggleBtn, newVerified && styles.toggleBtnActive]}
                  onPress={() => setNewVerified((v) => !v)}
                >
                  <Ionicons
                    name={newVerified ? 'checkmark-circle' : 'ellipse-outline'}
                    size={16}
                    color={newVerified ? '#FFFFFF' : '#94A3B8'}
                  />
                  <Text style={styles.toggleText}>Vérifié</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateAccounts} disabled={busy}>
                <Text style={styles.primaryBtnText}>Créer les comptes</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Liste ({accounts.length})</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity onPress={selectAllVisible}>
                    <Text style={styles.linkText}>Tout</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={clearSelection}>
                    <Text style={styles.linkText}>Aucun</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Filtrer par nom..."
                  placeholderTextColor="#64748B"
                  value={accountsSearch}
                  onChangeText={setAccountsSearch}
                />
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => loadAccounts(undefined, accountsSearch)}
                >
                  <Ionicons name="search" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={{ marginTop: 10 }}>
                {accounts.map((acc) => {
                  const checked = Boolean(selectedAdminIds[acc.id]);
                  return (
                    <TouchableOpacity
                      key={acc.id}
                      style={[styles.accountRow, checked && styles.accountRowActive]}
                      onPress={() => toggleAdminSelection(acc.id)}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={checked ? '#3B82F6' : '#64748B'}
                      />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.accountName}>
                          {acc.full_name} {acc.is_verified ? '✓' : ''}
                        </Text>
                        <Text style={styles.accountId} numberOfLines={1}>
                          {acc.language} • {acc.id}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {activeTab === 'profiles' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Actions sur un profil</Text>
            <TextInput
              style={styles.input}
              placeholder="profile_id cible"
              placeholderTextColor="#64748B"
              value={targetProfileId}
              onChangeText={setTargetProfileId}
              autoCapitalize="none"
            />

            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((n) => (
                <TouchableOpacity key={n} onPress={() => setStarValue(n)} style={styles.starBtn}>
                  <Ionicons
                    name={n <= starValue ? 'star' : 'star-outline'}
                    size={26}
                    color={n <= starValue ? '#FBBF24' : '#64748B'}
                  />
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleBulkStar} disabled={busy}>
              <Text style={styles.primaryBtnText}>Attribuer {starValue} étoile(s)</Text>
            </TouchableOpacity>

            <TextInput
              style={[styles.input, { minHeight: 90, textAlignVertical: 'top', marginTop: 14 }]}
              placeholder="Un commentaire ou une réponse par ligne"
              placeholderTextColor="#64748B"
              multiline
              value={profileContentsText}
              onChangeText={setProfileContentsText}
            />

            <TouchableOpacity
              style={styles.secondaryFullBtn}
              onPress={handleBulkCommentProfile}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Commenter le profil</Text>
            </TouchableOpacity>

            <TextInput
              style={[styles.input, { marginTop: 14 }]}
              placeholder="comment_id cible (pour répondre)"
              placeholderTextColor="#64748B"
              value={targetCommentId}
              onChangeText={setTargetCommentId}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.secondaryFullBtn}
              onPress={handleBulkReplyProfile}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Répondre au commentaire</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'announcements' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Actions sur une annonce</Text>
            <TextInput
              style={styles.input}
              placeholder="announcement_id cible"
              placeholderTextColor="#64748B"
              value={targetAnnouncementId}
              onChangeText={setTargetAnnouncementId}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleBulkLikeAnnouncement}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Liker l’annonce</Text>
            </TouchableOpacity>

            <TextInput
              style={[styles.input, { minHeight: 90, textAlignVertical: 'top', marginTop: 14 }]}
              placeholder="Un commentaire ou une réponse par ligne"
              placeholderTextColor="#64748B"
              multiline
              value={annContentsText}
              onChangeText={setAnnContentsText}
            />

            <TouchableOpacity
              style={styles.secondaryFullBtn}
              onPress={handleBulkCommentAnnouncement}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Commenter l’annonce</Text>
            </TouchableOpacity>

            <TextInput
              style={[styles.input, { marginTop: 14 }]}
              placeholder="comment_id d’annonce cible (pour répondre)"
              placeholderTextColor="#64748B"
              value={targetAnnCommentId}
              onChangeText={setTargetAnnCommentId}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.secondaryFullBtn}
              onPress={handleBulkReplyAnnouncement}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Répondre au commentaire d’annonce</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'pending' && (
          <View style={{ gap: 16 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Créer une annonce provisoire</Text>
              <TextInput
                style={styles.input}
                placeholder="profile_id de l’utilisateur"
                placeholderTextColor="#64748B"
                value={pendingProfileId}
                onChangeText={setPendingProfileId}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Titre de l’annonce"
                placeholderTextColor="#64748B"
                value={pendingTitle}
                onChangeText={setPendingTitle}
              />
              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                placeholder="Contenu de l’annonce"
                placeholderTextColor="#64748B"
                multiline
                value={pendingContent}
                onChangeText={setPendingContent}
              />
              <TextInput
                style={styles.input}
                placeholder="URLs images (séparées par virgule ou retour à la ligne)"
                placeholderTextColor="#64748B"
                value={pendingImagesText}
                onChangeText={setPendingImagesText}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="URLs vidéos (séparées par virgule ou retour à la ligne)"
                placeholderTextColor="#64748B"
                value={pendingVideosText}
                onChangeText={setPendingVideosText}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Lien externe (optionnel)"
                placeholderTextColor="#64748B"
                value={pendingLinkUrl}
                onChangeText={setPendingLinkUrl}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Titre du lien (optionnel)"
                placeholderTextColor="#64748B"
                value={pendingLinkTitle}
                onChangeText={setPendingLinkTitle}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleCreatePending} disabled={busy}>
                <Text style={styles.primaryBtnText}>Ajouter en provisoire</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>En attente ({pendingList.length})</Text>
                <TouchableOpacity onPress={() => loadPending()}>
                  <Text style={styles.linkText}>Actualiser</Text>
                </TouchableOpacity>
              </View>

              {pendingList.length === 0 ? (
                <Text style={styles.emptyText}>Aucune annonce provisoire.</Text>
              ) : (
                pendingList.map((item) => (
                  <View key={item.id} style={styles.pendingItem}>
                    <Text style={styles.pendingTitle}>{item.title}</Text>
                    <Text style={styles.pendingMeta}>profile_id : {item.profile_id}</Text>
                    <Text style={styles.pendingBody}>{item.content}</Text>
                    <View style={styles.row}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#10B981' }]}
                        onPress={() => handleApprovePending(item.id)}
                        disabled={busy}
                      >
                        <Text style={styles.primaryBtnText}>Valider & Publier</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { backgroundColor: '#EF4444' }]}
                        onPress={() => handleDeletePending(item.id)}
                        disabled={busy}
                      >
                        <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#070E26' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#0A1437',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  authBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  authTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
    backgroundColor: '#0A1437',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  tabBtnActive: { backgroundColor: '#3B82F6' },
  tabBtnText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  tabBtnTextActive: { color: '#FFFFFF' },
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#0D1B4B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59,130,246,0.25)',
  },
  selectionText: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  countInput: {
    width: 90,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#070E26',
    color: '#FFFFFF',
    fontSize: 12,
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.25)',
  },
  container: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.25)',
  },
  cardTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  input: {
    width: '100%',
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  toggleBtnActive: { backgroundColor: '#3B82F6' },
  toggleText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  primaryBtn: {
    width: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  secondaryFullBtn: {
    width: '100%',
    backgroundColor: 'rgba(59,130,246,0.35)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  secondaryBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  linkText: { color: '#93C5FD', fontSize: 13, fontWeight: '700' },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: 'rgba(7,14,38,0.65)',
  },
  accountRowActive: {
    borderWidth: 1,
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59,130,246,0.16)',
  },
  accountName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  accountId: { color: '#64748B', fontSize: 11, marginTop: 2 },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginVertical: 10 },
  starBtn: { padding: 4 },
  pendingItem: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(7,14,38,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    marginTop: 10,
    gap: 6,
  },
  pendingTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  pendingMeta: { color: '#FBBF24', fontSize: 11, fontWeight: '600' },
  pendingBody: { color: '#E2E8F0', fontSize: 13, lineHeight: 19 },
  emptyText: { color: '#94A3B8', fontSize: 13, textAlign: 'center', paddingVertical: 18 },
});
