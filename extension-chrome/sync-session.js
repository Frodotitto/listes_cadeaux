const SUPABASE_STORAGE_KEY = "sb-glufuwoyxbyljnnthmbq-auth-token";
const EXT_SESSION_KEY = "wishlist_ext_session";

function syncToExtension() {
  try {
    const raw = localStorage.getItem(SUPABASE_STORAGE_KEY);
    if (!raw) {
      chrome.storage.local.remove(EXT_SESSION_KEY);
      return;
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.access_token && parsed.user?.id) {
      chrome.storage.local.set({
        [EXT_SESSION_KEY]: {
          access_token: parsed.access_token,
          refresh_token: parsed.refresh_token,
          expires_at: parsed.expires_at,
          user: parsed.user
        }
      });
    }
  } catch (e) {}
}

// Sync au chargement de la page et à chaque changement
syncToExtension();
window.addEventListener("storage", (e) => {
  if (e.key === SUPABASE_STORAGE_KEY) syncToExtension();
});
