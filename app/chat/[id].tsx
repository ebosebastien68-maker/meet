// app/chat/[id].tsx
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import { Audio } from 'expo-av'
import { supabase } from '../../src/lib/supabase'
import { connectSocket, getSocket } from '../../src/lib/socket'

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://backhend-new-relation.onrender.com'

interface ChatMessage {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  message_type: 'text' | 'image' | 'audio'
  media_url?: string | null
  media_duration?: number | null
  created_at: string
}

export default function ChatScreen() {
  const { id, otherUserId, otherName } = useLocalSearchParams<{
    id: string
    otherUserId?: string
    otherName?: string
  }>()

  const conversationId = String(id || '')
  const [myUserId, setMyUserId] = useState<string>('')
  const [token, setToken] = useState<string>('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [otherOnline, setOtherOnline] = useState(false)
  const [otherTyping, setOtherTyping] = useState(false)
  const [recording, setRecording] = useState<Audio.Recording | null>(null)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [playingId, setPlayingId] = useState<string | null>(null)

  const listRef = useRef<FlatList>(null)
  const soundRef = useRef<Audio.Sound | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scrollToEnd = () => {
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true })
    }, 80)
  }

  const uploadMediaToStorage = async (uri: string, folder: 'images' | 'audio', ext: string, contentType: string) => {
    const response = await fetch(uri)
    const blob = await response.blob()
    const path = `${conversationId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

    const { error } = await supabase.storage.from('chat-media').upload(path, blob, {
      contentType,
      upsert: false,
    })

    if (error) throw error

    const { data } = supabase.storage.from('chat-media').getPublicUrl(path)
    return data.publicUrl
  }

  const sendPayload = useCallback(
    async (payload: {
      message_type: 'text' | 'image' | 'audio'
      content?: string
      media_url?: string
      media_duration?: number
    }) => {
      if (!token || !conversationId) return
      setSending(true)
      try {
        const res = await fetch(`${BACKEND_URL}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'send_message',
            conversation_id: conversationId,
            ...payload,
          }),
        })

        const json = await res.json()
        if (!res.ok) {
          Alert.alert('Erreur', json.error || 'Envoi impossible.')
          return
        }

        const msg: ChatMessage = json.message
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
        scrollToEnd()
      } catch {
        Alert.alert('Erreur', 'Impossible de contacter le serveur.')
      } finally {
        setSending(false)
      }
    },
    [token, conversationId]
  )

  useEffect(() => {
    let mounted = true
    let cleanupSocket: (() => void) | undefined

    ;(async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const session = sessionData?.session
        if (!session || !mounted) {
          setLoading(false)
          return
        }

        setMyUserId(session.user.id)
        setToken(session.access_token)

        const res = await fetch(`${BACKEND_URL}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            action: 'get_messages',
            conversation_id: conversationId,
          }),
        })

        if (res.ok) {
          const json = await res.json()
          if (mounted) setMessages(json.messages ?? [])
        }

        const socket = connectSocket(session.access_token)
        socket.emit('conversation:join', conversationId)

        const onNewMessage = (msg: ChatMessage) => {
          if (msg.conversation_id !== conversationId) return
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
          scrollToEnd()
        }

        const onPresenceList = (payload: { online_user_ids?: string[] }) => {
          if (otherUserId && Array.isArray(payload?.online_user_ids)) {
            setOtherOnline(payload.online_user_ids.includes(otherUserId))
          }
        }

        const onPresenceUpdate = (payload: { user_id: string; is_online: boolean }) => {
          if (otherUserId && payload.user_id === otherUserId) {
            setOtherOnline(Boolean(payload.is_online))
          }
        }

        const onTyping = (payload: { conversation_id: string; user_id: string; is_typing: boolean }) => {
          if (payload.conversation_id === conversationId && payload.user_id !== session.user.id) {
            setOtherTyping(Boolean(payload.is_typing))
          }
        }

        socket.on('message:new', onNewMessage)
        socket.on('presence:list', onPresenceList)
        socket.on('presence:update', onPresenceUpdate)
        socket.on('typing', onTyping)

        cleanupSocket = () => {
          const s = getSocket()
          s?.emit('conversation:leave', conversationId)
          s?.off('message:new', onNewMessage)
          s?.off('presence:list', onPresenceList)
          s?.off('presence:update', onPresenceUpdate)
          s?.off('typing', onTyping)
        }
      } finally {
        if (mounted) {
          setLoading(false)
          scrollToEnd()
        }
      }
    })()

    return () => {
      mounted = false
      cleanupSocket?.()
      if (timerRef.current) clearInterval(timerRef.current)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {})
      }
    }
  }, [conversationId, otherUserId])

  const handleTextChange = (text: string) => {
    setInput(text)
    const socket = getSocket()
    if (!socket) return

    socket.emit('typing', { conversation_id: conversationId, is_typing: text.length > 0 })
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing', { conversation_id: conversationId, is_typing: false })
    }, 1500)
  }

  const handleSendText = async () => {
    const trimmed = input.trim()
    if (!trimmed) return
    setInput('')
    getSocket()?.emit('typing', { conversation_id: conversationId, is_typing: false })
    await sendPayload({ message_type: 'text', content: trimmed })
  }

  const handlePickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      Alert.alert('Permission requise', 'Autorisez l’accès à la galerie pour envoyer une image.')
      return
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.75,
    })

    if (result.canceled || !result.assets?.[0]?.uri) return

    try {
      setSending(true)
      const asset = result.assets[0]
      const ext = asset.uri.split('.').pop()?.split('?')[0] || 'jpg'
      const publicUrl = await uploadMediaToStorage(asset.uri, 'images', ext, `image/${ext === 'jpg' ? 'jpeg' : ext}`)
      await sendPayload({ message_type: 'image', content: 'Image', media_url: publicUrl })
    } catch {
      Alert.alert('Erreur', 'Impossible d’envoyer l’image.')
    } finally {
      setSending(false)
    }
  }

  const handleToggleRecording = async () => {
    if (recording) {
      try {
        if (timerRef.current) clearInterval(timerRef.current)
        const duration = recordingSeconds
        await recording.stopAndUnloadAsync()
        const uri = recording.getURI()
        setRecording(null)
        setRecordingSeconds(0)

        if (!uri) return
        setSending(true)
        const publicUrl = await uploadMediaToStorage(uri, 'audio', 'm4a', 'audio/m4a')
        await sendPayload({
          message_type: 'audio',
          content: 'Note vocale',
          media_url: publicUrl,
          media_duration: duration,
        })
      } catch {
        Alert.alert('Erreur', 'Impossible d’envoyer la note vocale.')
      } finally {
        setSending(false)
      }
      return
    }

    try {
      const perm = await Audio.requestPermissionsAsync()
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Autorisez le micro pour enregistrer une note vocale.')
        return
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      })

      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      )
      setRecording(newRecording)
      setRecordingSeconds(0)
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1)
      }, 1000)
    } catch {
      Alert.alert('Erreur', 'Impossible de démarrer l’enregistrement.')
    }
  }

  const handlePlayAudio = async (msg: ChatMessage) => {
    if (!msg.media_url) return
    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync()
        soundRef.current = null
      }

      if (playingId === msg.id) {
        setPlayingId(null)
        return
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      })

      const { sound } = await Audio.Sound.createAsync({ uri: msg.media_url }, { shouldPlay: true })
      soundRef.current = sound
      setPlayingId(msg.id)

      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingId(null)
        }
      })
    } catch {
      setPlayingId(null)
      Alert.alert('Erreur', 'Lecture audio impossible.')
    }
  }

  const formatDuration = (sec?: number | null) => {
    const s = Math.max(0, sec ?? 0)
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${r.toString().padStart(2, '0')}`
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.header}>
        <Text style={styles.headerName}>{otherName || 'Discussion'}</Text>
        <View style={styles.headerStatusRow}>
          <View style={[styles.dot, otherOnline ? styles.online : styles.offline]} />
          <Text style={styles.headerStatus}>
            {otherTyping ? 'Écrit...' : otherOnline ? 'En ligne' : 'Hors ligne'}
          </Text>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isMe = item.sender_id === myUserId
          return (
            <View style={[styles.bubble, isMe ? styles.myBubble : styles.theirBubble]}>
              {item.message_type === 'image' && item.media_url ? (
                <Image source={{ uri: item.media_url }} style={styles.imageMsg} resizeMode="cover" />
              ) : item.message_type === 'audio' && item.media_url ? (
                <TouchableOpacity style={styles.audioRow} onPress={() => handlePlayAudio(item)}>
                  <Text style={[styles.audioIcon, isMe ? styles.myText : styles.theirText]}>
                    {playingId === item.id ? '⏸' : '▶'}
                  </Text>
                  <Text style={[styles.audioLabel, isMe ? styles.myText : styles.theirText]}>
                    Note vocale · {formatDuration(item.media_duration)}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={isMe ? styles.myText : styles.theirText}>{item.content}</Text>
              )}
            </View>
          )
        }}
      />

      <View style={styles.inputBar}>
        <TouchableOpacity style={styles.iconBtn} onPress={handlePickImage} disabled={sending || Boolean(recording)}>
          <Text style={styles.iconText}>📷</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.iconBtn, recording ? styles.recordingBtn : null]}
          onPress={handleToggleRecording}
          disabled={sending}
        >
          <Text style={styles.iconText}>{recording ? '⏹' : '🎤'}</Text>
        </TouchableOpacity>

        {recording ? (
          <View style={styles.recordingIndicator}>
            <Text style={styles.recordingText}>Enregistrement... {formatDuration(recordingSeconds)}</Text>
          </View>
        ) : (
          <TextInput
            style={styles.textInput}
            placeholder="Message..."
            value={input}
            onChangeText={handleTextChange}
            multiline
          />
        )}

        <TouchableOpacity
          style={[styles.sendBtn, (!input.trim() || sending || Boolean(recording)) && styles.sendBtnDisabled]}
          onPress={handleSendText}
          disabled={!input.trim() || sending || Boolean(recording)}
        >
          <Text style={styles.sendText}>{sending ? '...' : 'Envoyer'}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  headerName: { fontSize: 16, fontWeight: '700', color: '#111827' },
  headerStatusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  online: { backgroundColor: '#22C55E' },
  offline: { backgroundColor: '#9CA3AF' },
  headerStatus: { fontSize: 12, color: '#6B7280' },
  listContent: { padding: 12, gap: 8 },
  bubble: { maxWidth: '78%', padding: 10, borderRadius: 14 },
  myBubble: { alignSelf: 'flex-end', backgroundColor: '#2563EB' },
  theirBubble: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF' },
  myText: { color: '#FFFFFF', fontSize: 15 },
  theirText: { color: '#111827', fontSize: 15 },
  imageMsg: { width: 220, height: 220, borderRadius: 10 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, paddingHorizontal: 4 },
  audioIcon: { fontSize: 16, fontWeight: '700' },
  audioLabel: { fontSize: 14 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    gap: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordingBtn: { backgroundColor: '#FEE2E2' },
  iconText: { fontSize: 18 },
  textInput: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 15,
    color: '#111827',
  },
  recordingIndicator: { flex: 1, paddingHorizontal: 12 },
  recordingText: { color: '#DC2626', fontWeight: '600' },
  sendBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
})
