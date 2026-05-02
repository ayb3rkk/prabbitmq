import type { Cluster, ClusterFormValues, ClusterTestResult } from "@/lib/types";

const json = async <T,>(res: Response): Promise<T> => {
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(`${res.status}: ${msg}`);
  }
  return (await res.json()) as T;
};

export const clusterApi = {
  list: (signal?: AbortSignal) =>
    fetch("/api/clusters", { signal }).then(json<{ clusters: Cluster[] }>),

  getActive: (signal?: AbortSignal) =>
    fetch("/api/clusters/active", { signal }).then(json<Cluster>),

  create: (values: ClusterFormValues) =>
    fetch("/api/clusters", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    }).then(json<Cluster>),

  update: (id: string, patch: Partial<ClusterFormValues>) =>
    fetch(`/api/clusters/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }).then(json<Cluster>),

  remove: (id: string) =>
    fetch(`/api/clusters/${encodeURIComponent(id)}`, { method: "DELETE" }).then(
      json<{ ok: boolean }>
    ),

  activate: (id: string) =>
    fetch(`/api/clusters/${encodeURIComponent(id)}/activate`, { method: "POST" }).then(
      json<Cluster>
    ),

  /** Test arbitrary creds (used in the Add form before saving). */
  testNew: (values: { url: string; user: string; pass: string }) =>
    fetch("/api/clusters/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    }).then(json<ClusterTestResult>),

  /** Test a stored cluster (used by the manage-list "Test" button). */
  testStored: (id: string) =>
    fetch(`/api/clusters/${encodeURIComponent(id)}/test`, { method: "POST" }).then(
      json<ClusterTestResult>
    ),
};
