// src/lib/socket.ts
import { io, Socket } from 'socket.io-client'

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://backhend-new-relation.onrender.com'

let socket: Socket | null = null
let currentToken: string | null = null

export function getSocket(): Socket | null {
  return socket
}

export function connectSocket(accessToken: string): Socket {
  if (socket && currentToken === accessToken) {
    if (!socket.connected) {
      socket.connect()
    }
    return socket
  }

  if (socket) {
    socket.disconnect()
  }

  currentToken = accessToken
  socket = io(BACKEND_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
  })

  return socket
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect()
    socket = null
  }
  currentToken = null
}
