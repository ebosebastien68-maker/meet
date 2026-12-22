// app/admin.tsx
import React, { useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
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

type AdminTab =
  | 'accounts'
  | 'profiles'
  | 'announcements'
  | 'notifications'
  | 'reports'
  | 'pending'
  | 'search';
type ProfileSubAction = 'star' | 'comment' | 'reply';
type AnnouncementSubAction = 'like' | 'comment' | 'reply';
type SelectionMode = 'manual' | 'auto';
type SearchMode = 'profiles' | 'announcements';
type NotifTargetScope = 'all' | 'single';

interface AdminAccount {
  id: string;
  full_name: string;
  is_verified: boolean;
  language: string;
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

interface SystemNotification {
  id: string;
  recipient_id: string | null;
  category: string;
  actor_full_name: string | null;
  title: string;
  body: string | null;
  recipient_language: string | null;
  is_read: boolean;
  created_at: string;
}

interface ProfileReportItem {
  id: string;
  reported_profile_id: string;
  reporter_id: string | null;
  reporter_key: string;
  reason: string;
  created_at: string;
}

interface HiddenReportedProfile {
  id: string;
  full_name: string;
  slug: string | null;
  is_verified: boolean;
  account_type: string;
  is_hidden: boolean;
  created_at: string;
  reports_count: number;
  reports: ProfileReportItem[];
}

interface ProfileSearchResult {
  id: string;
  full_name: string;
  slug: string | null;
  is_verified: boolean;
  account_type: string;
  created_at: string;
}

interface AnnouncementSearchResult {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
}

interface CommentWithReplies {
  id: string;
  author_id: string;
  content: string;
  created_at: string;
  replies: {
    id: string;
    comment_id: string;
    author_id: string;
    content: string;
    created_at: string;
  }[];
}

export default function AdminScreen() {
  const router = useRouter();

  const [adminKey, setAdminKey] = useState<string>('');
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('accounts');
  const [busy, setBusy] = useState<boolean>(false);

  // Onglet Comptes
  const [newNamesText, setNewNamesText] = useState<string>('');
  const [newLang, setNewLang] = useState<string>('fr');
  const [newVerified, setNewVerified] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [accountsSearch, setAccountsSearch] = useState<string>('');

  // Onglet Profils
  const [profileSubAction, setProfileSubAction] = useState<ProfileSubAction>('star');
  const [profileTargetId, setProfileTargetId] = useState<string>('');
  const [profileStarValue, setProfileStarValue] = useState<number>(5);
  const [profileMode, setProfileMode] = useState<SelectionMode>('manual');
  const [profileAutoCount, setProfileAutoCount] = useState<string>('5');
  const [profileAdminSearch, setProfileAdminSearch] = useState<string>('');
  const [profileAdminResults, setProfileAdminResults] = useState<AdminAccount[]>([]);
  const [profileSelectedAdmins, setProfileSelectedAdmins] = useState<Record<string, AdminAccount>>({});
  const [profileContentText, setProfileContentText] = useState<string>('');

  // Onglet Annonces
  const [annSubAction, setAnnSubAction] = useState<AnnouncementSubAction>('like');
  const [annTargetId, setAnnTargetId] = useState<string>('');
  const [annMode, setAnnMode] = useState<SelectionMode>('manual');
  const [annAutoCount, setAnnAutoCount] = useState<string>('5');
  const [annAdminSearch, setAnnAdminSearch] = useState<string>('');
  const [annAdminResults, setAnnAdminResults] = useState<AdminAccount[]>([]);
  const [annSelectedAdmins, setAnnSelectedAdmins] = useState<Record<string, AdminAccount>>({});
  const [annContentText, setAnnContentText] = useState<string>('');

  // Onglet Notifications Système
  const [notifScope, setNotifScope] = useState<NotifTargetScope>('all');
  const [notifRecipientId, setNotifRecipientId] = useState<string>('');
  const [notifActorName, setNotifActorName] = useState<string>('MEET');
  const [notifTitle, setNotifTitle] = useState<string>('');
  const [notifBody, setNotifBody] = useState<string>('');
  const [notifLang, setNotifLang] = useState<string>('');
  const [systemNotifications, setSystemNotifications] = useState<SystemNotification[]>([]);

  // Onglet Signalements (Profils masqués)
  const [hiddenProfiles, setHiddenProfiles] = useState<HiddenReportedProfile[]>([]);

  // Onglet Pending (créées par les utilisateurs authentifiés)
  const [pendingList, setPendingList] = useState<PendingAnnouncement[]>([]);

  // Onglet Recherche d'ID
  const [searchMode, setSearchMode] = useState<SearchMode>('profiles');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [profileResults, setProfileResults] = useState<ProfileSearchResult[]>([]);
  const [announcementResults, setAnnouncementResults] = useState<AnnouncementSearchResult[]>([]);
  const [selectedProfileInfo, setSelectedProfileInfo] = useState<ProfileSearchResult | null>(null);
  const [selectedAnnInfo, setSelectedAnnInfo] = useState<AnnouncementSearchResult | null>(null);
  const [inspectedComments, setInspectedComments] = useState<CommentWithReplies[]>([]);
  const [loadingComments, setLoadingComments] = useState<boolean>(false);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n${message}`);
      return;
    }
    Alert.alert(title, message);
  };

  const copyId = async (label: string, value: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).clipboard) {
      try {
        await (navigator as any).clipboard.writeText(value);
        showAlert('Copié', `${label} : ${value}`);
        return;
      } catch {
        // Ignorer
      }
    }
    showAlert(label, value);
  };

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

  const loadSystemNotifications = useCallback(
    async (keyOverride?: string) => {
      const { ok, json } = await callAdminApi(
        { action: 'list_system_notifications', limit: 50, offset: 0 },
        keyOverride
      );
      if (!ok) throw new Error(json.error || 'Impossible de charger les notifications système.');
      setSystemNotifications(json.notifications || []);
    },
    [callAdminApi]
  );

  const loadHiddenReportedProfiles = useCallback(
    async (keyOverride?: string) => {
      const { ok, json } = await callAdminApi(
        { action: 'list_hidden_reported_profiles' },
        keyOverride
      );
      if (!ok) throw new Error(json.error || 'Impossible de charger les profils signalés.');
      setHiddenProfiles(json.profiles || []);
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
      await loadSystemNotifications(key);
      await loadHiddenReportedProfiles(key);
      await AsyncStorage.setItem(ADMIN_KEY_STORAGE, key).catch(() => {});
      setAuthenticated(true);
    } catch (err: any) {
      showAlert('Accès refusé', err.message || 'Clé administrateur invalide.');
    } finally {
      setAuthLoading(false);
    }
  };

  // ===== Onglet Comptes =====
  const handleCreateAccounts = async () => {
    const full_names = newNamesText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (full_names.length === 0) {
      showAlert('Info', 'Entrez au moins un nom complet (un par ligne ou séparé par des virgules).');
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
      showAlert('Succès', `${json.count} compte(s) admin créé(s).`);
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Recherche manuelle d'admin_users =====
  const searchAdminUsersFor = async (scope: 'profile' | 'announcement') => {
    const term = scope === 'profile' ? profileAdminSearch.trim() : annAdminSearch.trim();
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'list_admin_accounts',
        search: term,
        limit: 50,
        offset: 0,
      });
      if (!ok) throw new Error(json.error || 'Recherche impossible.');
      if (scope === 'profile') setProfileAdminResults(json.accounts || []);
      else setAnnAdminResults(json.accounts || []);
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleManualAdmin = (scope: 'profile' | 'announcement', acc: AdminAccount) => {
    if (scope === 'profile') {
      setProfileSelectedAdmins((prev) => {
        const next = { ...prev };
        if (next[acc.id]) delete next[acc.id];
        else next[acc.id] = acc;
        return next;
      });
    } else {
      setAnnSelectedAdmins((prev) => {
        const next = { ...prev };
        if (next[acc.id]) delete next[acc.id];
        else next[acc.id] = acc;
        return next;
      });
    }
  };

  const parseContents = (mode: SelectionMode, text: string): string[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (mode === 'auto') {
      return trimmed
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [trimmed];
  };

  // ===== Onglet Profils : Exécution =====
  const handleExecuteProfileAction = async () => {
    const targetId = profileTargetId.trim();
    if (!targetId) {
      showAlert(
        'Info',
        profileSubAction === 'reply' ? 'Entrez le comment_id cible.' : 'Entrez le user_id cible.'
      );
      return;
    }

    const selector =
      profileMode === 'manual'
        ? { admin_ids: Object.keys(profileSelectedAdmins) }
        : { count: Math.floor(Number(profileAutoCount) || 0) };

    if (profileMode === 'manual' && (!selector.admin_ids || selector.admin_ids.length === 0)) {
      showAlert('Info', 'Sélectionnez au moins un admin_id dans la liste.');
      return;
    }
    if (profileMode === 'auto' && (!selector.count || selector.count <= 0)) {
      showAlert('Info', 'Indiquez un nombre valide d’admin_id.');
      return;
    }

    setBusy(true);
    try {
      if (profileSubAction === 'star') {
        const { ok, json } = await callAdminApi({
          action: 'bulk_star_profile',
          profile_id: targetId,
          stars: profileStarValue,
          ...selector,
        });
        if (!ok) throw new Error(json.error || 'Action impossible.');
        showAlert('Succès', `${json.count} note(s) de ${profileStarValue} étoile(s) attribuée(s).`);
      } else {
        const contents = parseContents(profileMode, profileContentText);
        if (contents.length === 0) {
          showAlert('Info', 'Saisissez un texte (en auto, séparez plusieurs textes par ;).');
          return;
        }
        const action =
          profileSubAction === 'comment' ? 'bulk_comment_profile' : 'bulk_reply_profile_comment';
        const payload: Record<string, any> = {
          action,
          contents,
          ...selector,
        };
        if (profileSubAction === 'comment') payload.profile_id = targetId;
        else payload.comment_id = targetId;

        const { ok, json } = await callAdminApi(payload);
        if (!ok) throw new Error(json.error || 'Action impossible.');
        setProfileContentText('');
        showAlert('Succès', `${json.count} publication(s) effectuée(s).`);
      }
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Onglet Annonces : Exécution =====
  const handleExecuteAnnouncementAction = async () => {
    const targetId = annTargetId.trim();
    if (!targetId) {
      showAlert(
        'Info',
        annSubAction === 'reply' ? 'Entrez le comment_id cible.' : 'Entrez l’announcement_id cible.'
      );
      return;
    }

    const selector =
      annMode === 'manual'
        ? { admin_ids: Object.keys(annSelectedAdmins) }
        : { count: Math.floor(Number(annAutoCount) || 0) };

    if (annMode === 'manual' && (!selector.admin_ids || selector.admin_ids.length === 0)) {
      showAlert('Info', 'Sélectionnez au moins un admin_id dans la liste.');
      return;
    }
    if (annMode === 'auto' && (!selector.count || selector.count <= 0)) {
      showAlert('Info', 'Indiquez un nombre valide d’admin_id.');
      return;
    }

    setBusy(true);
    try {
      if (annSubAction === 'like') {
        const { ok, json } = await callAdminApi({
          action: 'bulk_like_announcement',
          announcement_id: targetId,
          ...selector,
        });
        if (!ok) throw new Error(json.error || 'Action impossible.');
        showAlert('Succès', `${json.count} like(s) ajouté(s).`);
      } else {
        const contents = parseContents(annMode, annContentText);
        if (contents.length === 0) {
          showAlert('Info', 'Saisissez un texte (en auto, séparez plusieurs textes par ;).');
          return;
        }
        const action =
          annSubAction === 'comment'
            ? 'bulk_comment_announcement'
            : 'bulk_reply_announcement_comment';
        const payload: Record<string, any> = {
          action,
          contents,
          ...selector,
        };
        if (annSubAction === 'comment') payload.announcement_id = targetId;
        else payload.comment_id = targetId;

        const { ok, json } = await callAdminApi(payload);
        if (!ok) throw new Error(json.error || 'Action impossible.');
        setAnnContentText('');
        showAlert('Succès', `${json.count} publication(s) effectuée(s).`);
      }
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Onglet Notifications Système =====
  const handleSendSystemNotification = async () => {
    const title = notifTitle.trim();
    if (!title) {
      showAlert('Info', 'Le titre de la notification est requis.');
      return;
    }
    if (notifScope === 'single' && !notifRecipientId.trim()) {
      showAlert('Info', 'Entrez le recipient_id (user_id) cible.');
      return;
    }

    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'send_system_notification',
        target_scope: notifScope,
        recipient_id: notifScope === 'single' ? notifRecipientId.trim() : null,
        actor_full_name: notifActorName.trim() || 'MEET',
        title,
        body: notifBody.trim(),
        recipient_language: notifLang.trim() || null,
      });
      if (!ok) throw new Error(json.error || 'Envoi impossible.');
      setNotifTitle('');
      setNotifBody('');
      if (notifScope === 'single') setNotifRecipientId('');
      await loadSystemNotifications();
      showAlert(
        'Succès',
        notifScope === 'all'
          ? 'Notification globale envoyée à tous les utilisateurs.'
          : 'Notification envoyée au destinataire.'
      );
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSystemNotification = async (notificationId: string) => {
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'delete_system_notification',
        notification_id: notificationId,
      });
      if (!ok) throw new Error(json.error || 'Suppression impossible.');
      setSystemNotifications((prev) => prev.filter((n) => n.id !== notificationId));
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Onglet Signalements (Profils masqués) =====
  const handleRestoreHiddenProfile = async (profileId: string, fullName: string) => {
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'restore_hidden_profile',
        profile_id: profileId,
        clear_reports: true,
      });
      if (!ok) throw new Error(json.error || 'Impossible de réactiver ce profil.');
      setHiddenProfiles((prev) => prev.filter((p) => p.id !== profileId));
      showAlert('Profil réactivé', `${fullName} est de nouveau visible et ses signalements ont été effacés.`);
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Onglet Pending =====
  const handleApprovePending = async (pendingId: string) => {
    setBusy(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'approve_pending_announcement',
        pending_id: pendingId,
      });
      if (!ok) throw new Error(json.error || 'Validation impossible.');
      setPendingList((prev) => prev.filter((item) => item.id !== pendingId));
      showAlert('Validée', 'Annonce publiée dans la table announcements.');
    } catch (err: any) {
      showAlert('Erreur', err.message);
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
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===== Onglet Recherche d'ID =====
  const handleRunIdSearch = async () => {
    setBusy(true);
    setSelectedProfileInfo(null);
    setSelectedAnnInfo(null);
    setInspectedComments([]);
    try {
      if (searchMode === 'profiles') {
        const { ok, json } = await callAdminApi({
          action: 'search_profiles',
          search: searchQuery.trim(),
          limit: 30,
        });
        if (!ok) throw new Error(json.error || 'Recherche impossible.');
        setProfileResults(json.profiles || []);
      } else {
        const { ok, json } = await callAdminApi({
          action: 'search_announcements',
          search: searchQuery.trim(),
          limit: 30,
        });
        if (!ok) throw new Error(json.error || 'Recherche impossible.');
        setAnnouncementResults(json.announcements || []);
      }
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleInspectProfile = async (p: ProfileSearchResult) => {
    setSelectedProfileInfo(p);
    setSelectedAnnInfo(null);
    setLoadingComments(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'get_profile_comments',
        profile_id: p.id,
      });
      if (!ok) throw new Error(json.error || 'Impossible de charger les commentaires.');
      setInspectedComments(json.comments || []);
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleInspectAnnouncement = async (a: AnnouncementSearchResult) => {
    setSelectedAnnInfo(a);
    setSelectedProfileInfo(null);
    setLoadingComments(true);
    try {
      const { ok, json } = await callAdminApi({
        action: 'get_announcement_comments',
        announcement_id: a.id,
      });
      if (!ok) throw new Error(json.error || 'Impossible de charger les commentaires.');
      setInspectedComments(json.comments || []);
    } catch (err: any) {
      showAlert('Erreur', err.message);
    } finally {
      setLoadingComments(false);
    }
  };

  const renderAdminSelector = (scope: 'profile' | 'announcement') => {
    const mode = scope === 'profile' ? profileMode : annMode;
    const setMode = scope === 'profile' ? setProfileMode : setAnnMode;
    const autoCount = scope === 'profile' ? profileAutoCount : annAutoCount;
    const setAutoCount = scope === 'profile' ? setProfileAutoCount : setAnnAutoCount;
    const searchVal = scope === 'profile' ? profileAdminSearch : annAdminSearch;
    const setSearchVal = scope === 'profile' ? setProfileAdminSearch : setAnnAdminSearch;
    const results = scope === 'profile' ? profileAdminResults : annAdminResults;
    const selectedMap = scope === 'profile' ? profileSelectedAdmins : annSelectedAdmins;
    const selectedList = Object.values(selectedMap);

    return (
      <View style={styles.selectorBox}>
        <Text style={styles.subLabel}>Choix des admin_id</Text>
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'manual' && styles.modeBtnActive]}
            onPress={() => setMode('manual')}
          >
            <Text style={[styles.modeBtnText, mode === 'manual' && styles.modeBtnTextActive]}>
              Manuel
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'auto' && styles.modeBtnActive]}
            onPress={() => setMode('auto')}
          >
            <Text style={[styles.modeBtnText, mode === 'auto' && styles.modeBtnTextActive]}>
              Automatique
            </Text>
          </TouchableOpacity>
        </View>

        {mode === 'auto' ? (
          <View style={{ marginTop: 10 }}>
            <TextInput
              style={styles.input}
              placeholder="Nombre d’admin_id (ex: 10)"
              placeholderTextColor="#64748B"
              keyboardType="numeric"
              value={autoCount}
              onChangeText={setAutoCount}
            />
          </View>
        ) : (
          <View style={{ marginTop: 10 }}>
            <View style={styles.row}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="Rechercher un nom complet..."
                placeholderTextColor="#64748B"
                value={searchVal}
                onChangeText={setSearchVal}
              />
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => searchAdminUsersFor(scope)}
              >
                <Ionicons name="search" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {selectedList.length > 0 && (
              <View style={styles.selectedChipsWrap}>
                {selectedList.map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={styles.selectedChip}
                    onPress={() => toggleManualAdmin(scope, s)}
                  >
                    <Text style={styles.selectedChipText}>{s.full_name}</Text>
                    <Ionicons name="close-circle" size={15} color="#93C5FD" />
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {results.length > 0 && (
              <View style={{ marginTop: 8 }}>
                {results.map((acc) => {
                  const checked = Boolean(selectedMap[acc.id]);
                  return (
                    <TouchableOpacity
                      key={acc.id}
                      style={[styles.accountRow, checked && styles.accountRowActive]}
                      onPress={() => toggleManualAdmin(scope, acc)}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={19}
                        color={checked ? '#3B82F6' : '#64748B'}
                      />
                      <Text style={styles.accountNameInline}>
                        {acc.full_name} {acc.is_verified ? '✓' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}
      </View>
    );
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

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsRow}
      >
        {(
          [
            { key: 'accounts', label: 'Comptes' },
            { key: 'profiles', label: 'Profils' },
            { key: 'announcements', label: 'Annonces' },
            { key: 'notifications', label: 'Notifications' },
            { key: 'reports', label: `Signalés (${hiddenProfiles.length})` },
            { key: 'pending', label: `Pending (${pendingList.length})` },
            { key: 'search', label: 'Recherche ID' },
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
      </ScrollView>

      <ScrollView contentContainerStyle={styles.container}>
        {/* ===================== ONGLET COMPTES ===================== */}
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
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleCreateAccounts}
                disabled={busy}
              >
                <Text style={styles.primaryBtnText}>Créer les comptes</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Liste ({accounts.length})</Text>
                <TouchableOpacity onPress={() => loadAccounts()}>
                  <Text style={styles.linkText}>Actualiser</Text>
                </TouchableOpacity>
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
                {accounts.map((acc) => (
                  <View key={acc.id} style={styles.accountRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.accountName}>
                        {acc.full_name} {acc.is_verified ? '✓' : ''}
                      </Text>
                      <Text style={styles.accountId} numberOfLines={1}>
                        {acc.language} • {acc.id}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* ===================== ONGLET PROFILS ===================== */}
        {activeTab === 'profiles' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Actions sur un profil</Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, marginBottom: 12 }}
            >
              {(
                [
                  { key: 'star', label: 'Attribuer des étoiles' },
                  { key: 'comment', label: 'Commenter' },
                  { key: 'reply', label: 'Répondre' },
                ] as { key: ProfileSubAction; label: string }[]
              ).map((a) => (
                <TouchableOpacity
                  key={a.key}
                  style={[styles.subTabBtn, profileSubAction === a.key && styles.subTabBtnActive]}
                  onPress={() => setProfileSubAction(a.key)}
                >
                  <Text
                    style={[
                      styles.subTabText,
                      profileSubAction === a.key && styles.subTabTextActive,
                    ]}
                  >
                    {a.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TextInput
              style={styles.input}
              placeholder={
                profileSubAction === 'reply' ? 'comment_id cible' : 'user_id (profile_id) cible'
              }
              placeholderTextColor="#64748B"
              value={profileTargetId}
              onChangeText={setProfileTargetId}
              autoCapitalize="none"
            />

            {profileSubAction === 'star' ? (
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity
                    key={n}
                    onPress={() => setProfileStarValue(n)}
                    style={styles.starBtn}
                  >
                    <Ionicons
                      name={n <= profileStarValue ? 'star' : 'star-outline'}
                      size={28}
                      color={n <= profileStarValue ? '#FBBF24' : '#64748B'}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                placeholder={
                  profileMode === 'auto'
                    ? 'Textes séparés par des points-virgules (;)'
                    : 'Écrire le commentaire ou la réponse...'
                }
                placeholderTextColor="#64748B"
                multiline
                value={profileContentText}
                onChangeText={setProfileContentText}
              />
            )}

            {renderAdminSelector('profile')}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleExecuteProfileAction}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {profileSubAction === 'star'
                    ? `Attribuer ${profileStarValue} étoile(s)`
                    : profileSubAction === 'comment'
                    ? 'Publier les commentaires'
                    : 'Publier les réponses'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ===================== ONGLET ANNONCES ===================== */}
        {activeTab === 'announcements' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Actions sur une annonce</Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, marginBottom: 12 }}
            >
              {(
                [
                  { key: 'like', label: 'Liker' },
                  { key: 'comment', label: 'Commenter' },
                  { key: 'reply', label: 'Répondre' },
                ] as { key: AnnouncementSubAction; label: string }[]
              ).map((a) => (
                <TouchableOpacity
                  key={a.key}
                  style={[styles.subTabBtn, annSubAction === a.key && styles.subTabBtnActive]}
                  onPress={() => setAnnSubAction(a.key)}
                >
                  <Text
                    style={[styles.subTabText, annSubAction === a.key && styles.subTabTextActive]}
                  >
                    {a.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TextInput
              style={styles.input}
              placeholder={
                annSubAction === 'reply' ? 'comment_id cible' : 'announcement_id cible'
              }
              placeholderTextColor="#64748B"
              value={annTargetId}
              onChangeText={setAnnTargetId}
              autoCapitalize="none"
            />

            {annSubAction !== 'like' && (
              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                placeholder={
                  annMode === 'auto'
                    ? 'Textes séparés par des points-virgules (;)'
                    : 'Écrire le commentaire ou la réponse...'
                }
                placeholderTextColor="#64748B"
                multiline
                value={annContentText}
                onChangeText={setAnnContentText}
              />
            )}

            {renderAdminSelector('announcement')}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleExecuteAnnouncementAction}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {annSubAction === 'like'
                    ? 'Liker l’annonce'
                    : annSubAction === 'comment'
                    ? 'Publier les commentaires'
                    : 'Publier les réponses'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ===================== ONGLET NOTIFICATIONS SYSTÈME ===================== */}
        {activeTab === 'notifications' && (
          <View style={{ gap: 16 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Envoyer une notification système</Text>

              <View style={[styles.row, { marginBottom: 12 }]}>
                <TouchableOpacity
                  style={[styles.modeBtn, notifScope === 'all' && styles.modeBtnActive]}
                  onPress={() => setNotifScope('all')}
                >
                  <Text
                    style={[styles.modeBtnText, notifScope === 'all' && styles.modeBtnTextActive]}
                  >
                    Tout le monde
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, notifScope === 'single' && styles.modeBtnActive]}
                  onPress={() => setNotifScope('single')}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      notifScope === 'single' && styles.modeBtnTextActive,
                    ]}
                  >
                    Un destinataire
                  </Text>
                </TouchableOpacity>
              </View>

              {notifScope === 'single' && (
                <TextInput
                  style={styles.input}
                  placeholder="recipient_id (UUID du destinataire)"
                  placeholderTextColor="#64748B"
                  value={notifRecipientId}
                  onChangeText={setNotifRecipientId}
                  autoCapitalize="none"
                />
              )}

              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Expéditeur (ex: MEET)"
                  placeholderTextColor="#64748B"
                  value={notifActorName}
                  onChangeText={setNotifActorName}
                />
                <TextInput
                  style={[styles.input, { width: 110 }]}
                  placeholder="Langue (fr)"
                  placeholderTextColor="#64748B"
                  value={notifLang}
                  onChangeText={setNotifLang}
                  autoCapitalize="none"
                />
              </View>

              <TextInput
                style={styles.input}
                placeholder="Titre de la notification"
                placeholderTextColor="#64748B"
                value={notifTitle}
                onChangeText={setNotifTitle}
              />

              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                placeholder="Message / corps de la notification..."
                placeholderTextColor="#64748B"
                multiline
                value={notifBody}
                onChangeText={setNotifBody}
              />

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSendSystemNotification}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {notifScope === 'all'
                      ? 'Envoyer à tout le monde'
                      : 'Envoyer au destinataire'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>
                  Historique ({systemNotifications.length})
                </Text>
                <TouchableOpacity onPress={() => loadSystemNotifications()}>
                  <Text style={styles.linkText}>Actualiser</Text>
                </TouchableOpacity>
              </View>

              {systemNotifications.length === 0 ? (
                <Text style={styles.emptyText}>Aucune notification système envoyée.</Text>
              ) : (
                systemNotifications.map((n) => (
                  <View key={n.id} style={styles.pendingItem}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.pendingTitle} numberOfLines={1}>
                        {n.title}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleDeleteSystemNotification(n.id)}
                        disabled={busy}
                      >
                        <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.pendingMeta}>
                      {n.recipient_id ? `Ciblée : ${n.recipient_id}` : 'Globale (tous)'}
                      {n.recipient_language ? ` • ${n.recipient_language}` : ''}
                    </Text>
                    {n.body ? <Text style={styles.pendingBody}>{n.body}</Text> : null}
                  </View>
                ))
              )}
            </View>
          </View>
        )}

        {/* ===================== ONGLET SIGNALEMENTS (PROFILS MASQUÉS) ===================== */}
        {activeTab === 'reports' && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                Profils signalés & masqués ({hiddenProfiles.length})
              </Text>
              <TouchableOpacity onPress={() => loadHiddenReportedProfiles()}>
                <Text style={styles.linkText}>Actualiser</Text>
              </TouchableOpacity>
            </View>

            {hiddenProfiles.length === 0 ? (
              <Text style={styles.emptyText}>Aucun profil masqué par signalement.</Text>
            ) : (
              hiddenProfiles.map((p) => (
                <View key={p.id} style={styles.reportCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.pendingTitle}>
                        {p.full_name} {p.is_verified ? '✓' : ''}
                      </Text>
                      <Text style={styles.accountId} numberOfLines={1}>
                        {p.id}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => copyId('profile_id', p.id)}>
                      <Ionicons name="copy-outline" size={18} color="#93C5FD" />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.reportCountText}>
                    {p.reports_count} signalement(s)
                  </Text>

                  {p.reports.length > 0 && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      {p.reports.map((r) => (
                        <View key={r.id} style={styles.reportItem}>
                          <Text style={styles.reportReason}>{r.reason}</Text>
                          <Text style={styles.reportMeta}>
                            {new Date(r.created_at).toLocaleString()} •{' '}
                            {r.reporter_id ? `user: ${r.reporter_id}` : `key: ${r.reporter_key}`}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: '#10B981', marginTop: 8 }]}
                    onPress={() => handleRestoreHiddenProfile(p.id, p.full_name)}
                    disabled={busy}
                  >
                    <Text style={styles.primaryBtnText}>Rendre visible</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        )}

        {/* ===================== ONGLET PENDING ===================== */}
        {activeTab === 'pending' && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Annonces provisoires ({pendingList.length})</Text>
              <TouchableOpacity onPress={() => loadPending()}>
                <Text style={styles.linkText}>Actualiser</Text>
              </TouchableOpacity>
            </View>

            {pendingList.length === 0 ? (
              <Text style={styles.emptyText}>Aucune annonce provisoire en attente.</Text>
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
        )}

        {/* ===================== ONGLET RECHERCHE ID ===================== */}
        {activeTab === 'search' && (
          <View style={{ gap: 16 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Trouver un ID</Text>
              <View style={[styles.row, { marginBottom: 10 }]}>
                <TouchableOpacity
                  style={[styles.modeBtn, searchMode === 'profiles' && styles.modeBtnActive]}
                  onPress={() => {
                    setSearchMode('profiles');
                    setSelectedAnnInfo(null);
                    setInspectedComments([]);
                  }}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      searchMode === 'profiles' && styles.modeBtnTextActive,
                    ]}
                  >
                    Profils
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, searchMode === 'announcements' && styles.modeBtnActive]}
                  onPress={() => {
                    setSearchMode('announcements');
                    setSelectedProfileInfo(null);
                    setInspectedComments([]);
                  }}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      searchMode === 'announcements' && styles.modeBtnTextActive,
                    ]}
                  >
                    Annonces
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder={
                    searchMode === 'profiles'
                      ? 'Rechercher par nom complet...'
                      : 'Rechercher par titre...'
                  }
                  placeholderTextColor="#64748B"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleRunIdSearch}>
                  <Ionicons name="search" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={{ marginTop: 12 }}>
                {searchMode === 'profiles'
                  ? profileResults.map((p) => (
                      <TouchableOpacity
                        key={p.id}
                        style={[
                          styles.accountRow,
                          selectedProfileInfo?.id === p.id && styles.accountRowActive,
                        ]}
                        onPress={() => handleInspectProfile(p)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.accountName}>
                            {p.full_name} {p.is_verified ? '✓' : ''}
                          </Text>
                          <Text style={styles.accountId} numberOfLines={1}>
                            {p.id}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => copyId('profile_id', p.id)}>
                          <Ionicons name="copy-outline" size={18} color="#93C5FD" />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    ))
                  : announcementResults.map((a) => (
                      <TouchableOpacity
                        key={a.id}
                        style={[
                          styles.accountRow,
                          selectedAnnInfo?.id === a.id && styles.accountRowActive,
                        ]}
                        onPress={() => handleInspectAnnouncement(a)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.accountName}>{a.title}</Text>
                          <Text style={styles.accountId} numberOfLines={1}>
                            {a.id}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => copyId('announcement_id', a.id)}>
                          <Ionicons name="copy-outline" size={18} color="#93C5FD" />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    ))}
              </View>
            </View>

            {(selectedProfileInfo || selectedAnnInfo) && (
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {selectedProfileInfo
                      ? selectedProfileInfo.full_name
                      : selectedAnnInfo?.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() =>
                      copyId(
                        selectedProfileInfo ? 'profile_id' : 'announcement_id',
                        selectedProfileInfo ? selectedProfileInfo.id : selectedAnnInfo!.id
                      )
                    }
                  >
                    <Text style={styles.linkText}>Copier ID</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.pendingMeta}>
                  ID : {selectedProfileInfo ? selectedProfileInfo.id : selectedAnnInfo?.id}
                </Text>

                {loadingComments ? (
                  <ActivityIndicator color="#3B82F6" style={{ marginTop: 14 }} />
                ) : inspectedComments.length === 0 ? (
                  <Text style={styles.emptyText}>Aucun commentaire trouvé.</Text>
                ) : (
                  <View style={{ marginTop: 12, gap: 10 }}>
                    {inspectedComments.map((c) => (
                      <View key={c.id} style={styles.commentBox}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.commentIdText} numberOfLines={1}>
                            comment_id : {c.id}
                          </Text>
                          <TouchableOpacity onPress={() => copyId('comment_id', c.id)}>
                            <Ionicons name="copy-outline" size={16} color="#93C5FD" />
                          </TouchableOpacity>
                        </View>
                        <Text style={styles.commentBody}>{c.content}</Text>

                        {c.replies.length > 0 && (
                          <View style={{ marginTop: 8, paddingLeft: 10, gap: 6 }}>
                            {c.replies.map((r) => (
                              <View key={r.id} style={styles.replyBox}>
                                <View style={styles.rowBetween}>
                                  <Text style={styles.commentIdText} numberOfLines={1}>
                                    reply_id : {r.id}
                                  </Text>
                                  <TouchableOpacity onPress={() => copyId('reply_id', r.id)}>
                                    <Ionicons name="copy-outline" size={14} color="#93C5FD" />
                                  </TouchableOpacity>
                                </View>
                                <Text style={styles.commentBody}>{r.content}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}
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
  tabsScroll: {
    maxHeight: 54,
    backgroundColor: '#0A1437',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.12)',
  },
  tabsRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  tabBtnActive: { backgroundColor: '#3B82F6' },
  tabBtnText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  tabBtnTextActive: { color: '#FFFFFF' },
  subTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.2)',
  },
  subTabBtnActive: {
    backgroundColor: 'rgba(59,130,246,0.25)',
    borderColor: '#3B82F6',
  },
  subTabText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  subTabTextActive: { color: '#FFFFFF' },
  container: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.25)',
  },
  cardTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  subLabel: { color: '#CBD5E1', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  selectorBox: {
    marginTop: 8,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(7,14,38,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.2)',
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.2)',
  },
  modeBtnActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  modeBtnText: { color: '#94A3B8', fontSize: 13, fontWeight: '700' },
  modeBtnTextActive: { color: '#FFFFFF' },
  selectedChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(59,130,246,0.22)',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  selectedChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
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
  accountNameInline: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', marginLeft: 8 },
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
  reportCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(7,14,38,0.8)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
    marginTop: 10,
    gap: 6,
  },
  reportCountText: { color: '#FCA5A5', fontSize: 12, fontWeight: '800' },
  reportItem: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(13,27,75,0.85)',
    borderLeftWidth: 2,
    borderLeftColor: '#EF4444',
  },
  reportReason: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  reportMeta: { color: '#94A3B8', fontSize: 11, marginTop: 2 },
  pendingTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  pendingMeta: { color: '#FBBF24', fontSize: 11, fontWeight: '600' },
  pendingBody: { color: '#E2E8F0', fontSize: 13, lineHeight: 19 },
  commentBox: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(7,14,38,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.2)',
  },
  replyBox: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(13,27,75,0.8)',
    borderLeftWidth: 2,
    borderLeftColor: '#3B82F6',
  },
  commentIdText: { color: '#93C5FD', fontSize: 11, fontWeight: '700', flex: 1, marginRight: 8 },
  commentBody: { color: '#E2E8F0', fontSize: 13, lineHeight: 18 },
  emptyText: { color: '#94A3B8', fontSize: 13, textAlign: 'center', paddingVertical: 18 },
});
