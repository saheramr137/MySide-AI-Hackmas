import {
  PreferencesResponseSchema,
  type Locale,
  type UpdatePreferencesRequest,
} from "@myside/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { useI18n } from "@/i18n/i18n";
import { apiRequest, hasCode } from "@/lib/api-client";
import { preferencesQuery, viewQuery } from "@/lib/queries";

/** Saves confirmed preferences, one change at a time. */
export function useSavePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: "preferences" },
    mutationFn: async (changes: UpdatePreferencesRequest["changes"]) => {
      const current = await queryClient.ensureQueryData(preferencesQuery);
      if (!current) return null;
      return apiRequest("/api/preferences", PreferencesResponseSchema, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedVersion: current.version, changes }),
      });
    },
    onSuccess: async (saved, changes) => {
      queryClient.setQueryData(preferencesQuery.queryKey, saved);
      // The capacity decides which batches are safe, so the view is assessed again.
      if (changes.ovenCapacity !== undefined) {
        await queryClient.invalidateQueries({ queryKey: viewQuery("orders").queryKey });
      }
    },
    onError: async (error) => {
      if (hasCode(error, "STALE_VERSION")) {
        await queryClient.invalidateQueries({ queryKey: preferencesQuery.queryKey });
      }
    },
  });
}

/**
 * Changes the language of the interface at once, and remembers it for this person on every device. It
 * has nothing to do with the language of a request, which can be either.
 */
export function useLanguage() {
  const { locale, setLocale } = useI18n();
  const save = useSavePreferences();
  return {
    locale,
    failed: save.isError,
    choose: (next: Locale) => {
      setLocale(next);
      save.mutate(
        { locale: next },
        {
          // Something else changed first. The latest choice of language is still the one that counts.
          onError: (error) => {
            if (hasCode(error, "STALE_VERSION")) save.mutate({ locale: next });
          },
        },
      );
    },
  };
}

/** Applies the person's own language when they sign in on a device that uses another. */
export function PersonalLanguage() {
  const { setLocale } = useI18n();
  const personal = useQuery(preferencesQuery).data?.preferences.locale;
  const apply = useEffectEvent((locale: Locale) => setLocale(locale));
  useEffect(() => {
    if (personal) apply(personal);
  }, [personal]);
  return null;
}
