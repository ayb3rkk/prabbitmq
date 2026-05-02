import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

// Tiny helper to read/write a single URL search param without losing siblings.
export const useUrlParam = (
  key: string,
  fallback = ""
): [string, (next: string) => void] => {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? fallback;
  const setValue = useCallback(
    (next: string) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (!next || next === fallback) p.delete(key);
          else p.set(key, next);
          return p;
        },
        { replace: true }
      );
    },
    [key, fallback, setParams]
  );
  return [value, setValue];
};
