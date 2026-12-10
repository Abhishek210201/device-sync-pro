import { useEffect, useState } from "react";
import { api } from "../lib/api.js";

/** Loads a file through the authenticated API and returns a local object URL for previews. */
export function useBlobUrl(fileId, enabled) {
  const [state, setState] = useState({ url: null, error: false });

  useEffect(() => {
    if (!enabled || !fileId) return undefined;
    let url = null;
    let active = true;
    api
      .get(`/files/${fileId}/download`, { responseType: "blob" })
      .then((res) => {
        if (!active) return;
        url = URL.createObjectURL(res.data);
        setState({ url, error: false });
      })
      .catch(() => active && setState({ url: null, error: true }));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileId, enabled]);

  return state;
}
