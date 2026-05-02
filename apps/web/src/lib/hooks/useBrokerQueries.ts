import { useQuery } from "@tanstack/react-query";
import { brokerApi } from "@/lib/api/broker";

const POLL_MS = 5000;

export const useMeta = () =>
  useQuery({
    queryKey: ["meta"],
    queryFn: ({ signal }) => brokerApi.meta(signal),
    staleTime: 60_000,
  });

export const useOverview = () =>
  useQuery({
    queryKey: ["overview"],
    queryFn: ({ signal }) => brokerApi.overview(signal),
    refetchInterval: POLL_MS,
  });

export const useVhosts = () =>
  useQuery({
    queryKey: ["vhosts"],
    queryFn: ({ signal }) => brokerApi.vhosts(signal),
    staleTime: 60_000,
  });

export const useQueues = (vhost?: string) =>
  useQuery({
    queryKey: ["queues", vhost ?? "*"],
    queryFn: ({ signal }) => brokerApi.queues(vhost === "*" ? undefined : vhost, signal),
    refetchInterval: POLL_MS,
  });

export const useQueueDetail = (vhost: string | undefined, name: string | undefined) =>
  useQuery({
    queryKey: ["queue", vhost, name],
    queryFn: ({ signal }) => brokerApi.queue(vhost!, name!, signal),
    enabled: !!vhost && !!name,
    refetchInterval: POLL_MS,
  });

export const usePeek = (vhost: string | undefined, name: string | undefined, count = 5) =>
  useQuery({
    queryKey: ["peek", vhost, name, count],
    queryFn: ({ signal }) => brokerApi.peek(vhost!, name!, count, signal),
    enabled: !!vhost && !!name,
    staleTime: 10_000,
  });

export const useBindings = (vhost: string | undefined, name: string | undefined) =>
  useQuery({
    queryKey: ["bindings", vhost, name],
    queryFn: ({ signal }) => brokerApi.bindings(vhost!, name!, signal),
    enabled: !!vhost && !!name,
    staleTime: 30_000,
  });

// Error groups are user-triggered (not auto-polled) — peeking 50+ messages
// has a real cost on the broker (each message gets its redelivered counter
// incremented). Stale time is generous so navigating away and back doesn't
// re-issue the call.
export const useErrorGroups = (
  vhost: string | undefined,
  name: string | undefined,
  enabled = true,
  count = 50
) =>
  useQuery({
    queryKey: ["error-groups", vhost, name, count],
    queryFn: ({ signal }) => brokerApi.errorGroups(vhost!, name!, count, signal),
    enabled: !!vhost && !!name && enabled,
    staleTime: 60_000,
  });

export const useExchanges = () =>
  useQuery({
    queryKey: ["exchanges"],
    queryFn: ({ signal }) => brokerApi.exchanges(signal),
    refetchInterval: POLL_MS,
  });

export const useConnections = () =>
  useQuery({
    queryKey: ["connections"],
    queryFn: ({ signal }) => brokerApi.connections(signal),
    refetchInterval: POLL_MS,
  });

export const useNodes = () =>
  useQuery({
    queryKey: ["nodes"],
    queryFn: ({ signal }) => brokerApi.nodes(signal),
    refetchInterval: POLL_MS,
  });
