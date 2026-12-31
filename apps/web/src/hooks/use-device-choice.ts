import { useState } from "react";

/** A yes or no about the arrangement of the screen, kept on this device. It says nothing about the person's data. */
export function useDeviceChoice(key: string): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) === "yes";
    } catch {
      return false;
    }
  });
  return [
    value,
    (next) => {
      try {
        if (next) localStorage.setItem(key, "yes");
        else localStorage.removeItem(key);
      } catch {
        // Storage can be unavailable; the choice then lasts until reload.
      }
      setValue(next);
    },
  ];
}
