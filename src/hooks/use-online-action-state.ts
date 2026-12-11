"use client";

import * as React from "react";
import {
  isBrowserOffline,
  OFFLINE_MUTATION_ERROR_MESSAGE,
  runOnlineMutation,
  type OfflineMutationErrorResult,
} from "@/lib/offline-mutation";

/**
 * Wraps a form Server Action with online-only protection and explicit FormData submission
 * via `onSubmit` so React 19 never resets uncontrolled form inputs when a request fails
 * offline or mid-flight.
 */
export function useOnlineActionState<
  TState extends { status: string; message?: string },
>(
  action: (prevState: TState, formData: FormData) => Promise<TState>,
  initialState: TState,
) {
  const [state, setState] = React.useState<TState | OfflineMutationErrorResult>(
    initialState,
  );
  const [isPending, startTransition] = React.useTransition();

  const handleSubmit = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isBrowserOffline()) {
        setState({
          status: "error",
          message: OFFLINE_MUTATION_ERROR_MESSAGE,
        });
        return;
      }

      const formData = new FormData(event.currentTarget);
      const currentState = state as TState;
      startTransition(async () => {
        const nextState = await runOnlineMutation(() =>
          action(currentState, formData),
        );
        setState(nextState);
      });
    },
    [action, state],
  );

  return { state, handleSubmit, isPending };
}
