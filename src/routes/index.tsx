import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { GameScreen } from '#/components/GameScreen'
import { JoinGate } from '#/components/JoinGate'
import { Landing } from '#/components/Landing'
import { Lobby } from '#/components/Lobby'
import { SeedRoomEntry } from '#/components/SeedRoomEntry'
import { LoadingScreen, NoticeScreen } from '#/components/StatusScreens'
import { normalizeRoomCode } from '#/game/codes'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { RoomLookup, RoomSnapshot } from '#/game/types'
import { LIVE_POLL_MS, keepNewestLookup, roomKey } from '#/lib/room-client'
import { lookupRoomFn } from '#/server/functions'

interface GameSearch {
  room?: string
}

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): GameSearch => {
    const raw = search.room
    if (typeof raw !== 'string') return {}
    const room = normalizeRoomCode(raw)
    return room ? { room } : {}
  },
  component: GamePage,
})

function GamePage() {
  const { room: roomCode } = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const lookupQuery = useQuery<RoomLookup>({
    queryKey: roomKey(roomCode ?? ''),
    queryFn: async () => {
      const next = await lookupRoomFn({ data: { code: roomCode ?? '' } })
      const previous = queryClient.getQueryData<RoomLookup>(
        roomKey(roomCode ?? ''),
      )
      return keepNewestLookup(previous, next)
    },
    enabled: Boolean(roomCode),
    refetchInterval: (query) =>
      query.state.data?.status === 'ok' ? LIVE_POLL_MS : false,
    refetchIntervalInBackground: false,
  })

  function enterRoom(room: RoomSnapshot) {
    queryClient.setQueryData<RoomLookup>(roomKey(room.code), {
      status: 'ok',
      room,
    })
    if (roomCode !== room.code) {
      void navigate({ to: '/', search: { room: room.code } })
    }
  }

  function goHome() {
    void navigate({ to: '/', search: {} })
  }

  if (!roomCode) {
    return <Landing onEntered={enterRoom} />
  }

  const lookup = lookupQuery.data
  const reconnecting = lookupQuery.isError && Boolean(lookup)

  let content: ReactNode
  if (!lookup) {
    if (lookupQuery.isError) {
      content = (
        <NoticeScreen
          eyebrow="Connection lost"
          title="We couldn't load that room."
          message="The room server didn't answer. Check your connection and try again — your seat stays saved in this browser."
          onHome={goHome}
          onRetry={() => {
            void lookupQuery.refetch()
          }}
        />
      )
    } else {
      content = <LoadingScreen label="Finding your room…" />
    }
  } else if (lookup.status === 'invalid_code') {
    content = (
      <NoticeScreen
        title="That room code doesn't look right."
        message="Room codes are five characters from letters and numbers, without 0, 1, I or O. Check the code with your host and try again."
        onHome={goHome}
      />
    )
  } else if (lookup.status === 'not_found') {
    content = (
      <NoticeScreen
        title={`Room ${lookup.code} wasn't found.`}
        message="Double-check the code with your host. Rooms live on this server, so the code must match exactly."
        onHome={goHome}
      />
    )
  } else if (lookup.status === 'join') {
    content =
      import.meta.env.DEV && lookup.code === DEMO_ROOM_CODE ? (
        <SeedRoomEntry code={lookup.code} onHome={goHome} />
      ) : (
        <JoinGate code={lookup.code} onJoined={enterRoom} onHome={goHome} />
      )
  } else if (lookup.room.phase === 'lobby') {
    content = <Lobby room={lookup.room} onExit={goHome} />
  } else {
    content = <GameScreen room={lookup.room} />
  }

  return (
    <>
      {reconnecting && (
        <div
          className="fixed inset-x-0 top-3 z-50 mx-auto w-fit rounded-full border border-accent/40 bg-canvas-soft/95 px-4 py-2 text-xs font-bold text-accent-soft shadow-xl"
          role="status"
        >
          Connection blip — retrying live updates…
        </div>
      )}
      {content}
    </>
  )
}
