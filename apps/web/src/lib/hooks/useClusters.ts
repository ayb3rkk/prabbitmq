import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clusterApi } from "@/lib/api/clusters";
import type { Cluster, ClusterFormValues } from "@/lib/types";

const STATUS_POLL_MS = 30_000;

export const useClusters = () =>
  useQuery({
    queryKey: ["clusters"],
    queryFn: ({ signal }) => clusterApi.list(signal).then((r) => r.clusters),
    refetchInterval: STATUS_POLL_MS,
    staleTime: 5_000,
  });

export const useActiveCluster = (): Cluster | undefined => {
  const { data: clusters } = useClusters();
  return clusters?.find((c) => c.isActive);
};

// All broker-touching queries are scoped to the active cluster's id.
// Switching clusters invalidates everything that depends on it. We do this
// with a single root invalidation rather than tagging every key — simpler
// and avoids stale data flicker during the switch.
const useResetBrokerCaches = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["overview"] });
    qc.invalidateQueries({ queryKey: ["queues"] });
    qc.invalidateQueries({ queryKey: ["queue"] });
    qc.invalidateQueries({ queryKey: ["bindings"] });
    qc.invalidateQueries({ queryKey: ["peek"] });
    qc.invalidateQueries({ queryKey: ["exchanges"] });
    qc.invalidateQueries({ queryKey: ["connections"] });
    qc.invalidateQueries({ queryKey: ["nodes"] });
    qc.invalidateQueries({ queryKey: ["vhosts"] });
    qc.invalidateQueries({ queryKey: ["meta"] });
  };
};

export const useActivateCluster = () => {
  const qc = useQueryClient();
  const reset = useResetBrokerCaches();
  return useMutation({
    mutationFn: (id: string) => clusterApi.activate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      reset();
    },
  });
};

export const useCreateCluster = () => {
  const qc = useQueryClient();
  const reset = useResetBrokerCaches();
  return useMutation({
    mutationFn: (values: ClusterFormValues) => clusterApi.create(values),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      reset();
    },
  });
};

export const useUpdateCluster = () => {
  const qc = useQueryClient();
  const reset = useResetBrokerCaches();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<ClusterFormValues> }) =>
      clusterApi.update(id, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      reset();
    },
  });
};

export const useDeleteCluster = () => {
  const qc = useQueryClient();
  const reset = useResetBrokerCaches();
  return useMutation({
    mutationFn: (id: string) => clusterApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      reset();
    },
  });
};
