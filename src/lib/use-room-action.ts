import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { CommandResult, RoomAction, RoomSnapshot } from '#/game/types'
import { roomCommandFn } from '#/server/functions'
import { roomKey } from './room-client'

interface ActionOptions {
  onSuccess?: (room: RoomSnapshot) => void
}

/**
 * Sends one versioned room command and keeps the room query in sync.
 * Each panel owns its own hook so errors and busy states stay local.
 */
export function useRoomAction(code: string, expectedVersion: number) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation<
    CommandResult,
    Error,
    { expectedVersion: number; action: RoomAction }
  >({
    mutationFn: (variables) =>
      roomCommandFn({
        data: {
          code,
          expectedVersion: variables.expectedVersion,
          action: variables.action,
        },
      }),
  })

  function run(action: RoomAction, options?: ActionOptions) {
    setError(null)
    mutation.mutate(
      { expectedVersion, action },
      {
        onSuccess: (result) => {
          if (result.ok) {
            queryClient.setQueryData(roomKey(code), {
              status: 'ok',
              room: result.room,
            })
            options?.onSuccess?.(result.room)
            return
          }
          setError(result.message)
          if (
            result.error === 'conflict' ||
            result.error === 'room_not_found'
          ) {
            void queryClient.invalidateQueries({ queryKey: roomKey(code) })
          }
        },
        onError: () => {
          setError('Connection hiccup. Check your signal and try again.')
          void queryClient.invalidateQueries({ queryKey: roomKey(code) })
        },
      },
    )
  }

  return {
    run,
    pending: mutation.isPending,
    error,
    clearError: () => setError(null),
  }
}
